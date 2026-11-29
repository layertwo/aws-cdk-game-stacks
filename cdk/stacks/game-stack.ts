import * as path from "node:path";
import {
  Duration,
  Stack,
  StackProps,
  Tags,
} from "aws-cdk-lib";
import * as appscaling from "aws-cdk-lib/aws-applicationautoscaling";
import * as autoscaling from "aws-cdk-lib/aws-autoscaling";
import * as backup from "aws-cdk-lib/aws-backup";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as efs from "aws-cdk-lib/aws-efs";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as logs from "aws-cdk-lib/aws-logs";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as ssm from "aws-cdk-lib/aws-ssm";
import { PythonFunction } from "@layertwo/cdk-constructs";
import { Construct } from "constructs";

import {
  GameProperties,
} from "../config";
import {
  ec2InstancesRead,
  ecsClusterReadPolicy,
  ecsClusterUpdatePolicy,
  r53UpdatePolicy,
  ssmGetParameterPolicy,
  ssmPutParameterPolicy,
} from "../aws-common/iam";

const LAMBDA_ROOT = path.join(__dirname, "..", "..", "lambda");
const LAMBDA_INDEX = "src/entrypoint/__init__.py";
const LAMBDA_EXCLUDES = ["htmlcov", ".pytest_cache", "coverage.xml"];

function toCwCron(expr: string): appscaling.Schedule {
  const [minute, hour, dom, month, dow] = expr.split(" ");
  const dayOfMonth = dow !== "*" && dom === "*" ? "?" : dom;
  return appscaling.Schedule.expression(`cron(${minute} ${hour} ${dayOfMonth} ${month} ${dow} *)`);
}

export class GameStack extends Stack {
  readonly props: GameProperties;
  readonly service: ecs.BaseService;

  private _vpc?: ec2.Vpc;
  private _cluster?: ecs.Cluster;
  private _asg?: autoscaling.AutoScalingGroup;
  private _launchTemplate?: ec2.LaunchTemplate;
  private _efsSecurityGroup?: ec2.SecurityGroup;
  private _instanceRole?: iam.Role;
  private _instanceSecurityGroup?: ec2.SecurityGroup;
  private _task?: ecs.TaskDefinition;
  private _fileSystem?: efs.FileSystem;
  private _ecsVolume?: ecs.Volume;
  private _ecsTaskRule?: events.Rule;
  private _hostedZone?: route53.IHostedZone;
  private _taskCountLambda?: PythonFunction;
  private scalableTask?: ReturnType<ecs.BaseService["autoScaleTaskCount"]>;

  constructor(scope: Construct, props: GameProperties, stackProps?: StackProps) {
    super(scope, `${props.name.charAt(0).toUpperCase()}${props.name.slice(1).toLowerCase()}Stack`, stackProps);
    this.props = props;

    this.service = this.createGameService();

    if (this.props.webhookEnabled) {
      this.createWebhookLambda();
    }

    if (this.props.autoStart && this.props.serviceType === "EC2") {
      this.createAsgScheduledActions();
    }

    if (this.props.autoStart && this.props.serviceType === "Fargate") {
      this.createFargateScheduledActions();
    }

    if (this.props.domainName) {
      this.createDnsUpdateLambda();
    }

    Tags.of(this).add("game", this.props.name.toLowerCase());
  }

  qualifyName(name: string): string {
    return `${this.props.name}${name}`;
  }

  get vpc(): ec2.Vpc {
    return (this._vpc ??= new ec2.Vpc(this, this.qualifyName("Vpc"), {
      vpcName: this.qualifyName("Vpc"),
      subnetConfiguration: [
        {
          name: this.qualifyName("Public"),
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
      maxAzs: 99,
    }));
  }

  get cluster(): ecs.Cluster {
    return (this._cluster ??= this.createCluster());
  }

  private createCluster(): ecs.Cluster {
    const name = this.qualifyName("Cluster");
    const cluster = new ecs.Cluster(this, name, { clusterName: name, vpc: this.vpc });
    if (this.props.serviceType === "EC2") {
      const capacityProvider = new ecs.AsgCapacityProvider(this, "AsgCapacityProvider", {
        autoScalingGroup: this.asg,
        enableManagedTerminationProtection: !this.props.autoStart,
      });
      cluster.addAsgCapacityProvider(capacityProvider);
    }
    return cluster;
  }

  get asg(): autoscaling.AutoScalingGroup {
    return (this._asg ??= new autoscaling.AutoScalingGroup(this, this.qualifyName("Asg"), {
      autoScalingGroupName: this.qualifyName("Asg"),
      vpc: this.vpc,
      minCapacity: 0,
      maxCapacity: 1,
      newInstancesProtectedFromScaleIn: false,
      capacityRebalance: true,
      launchTemplate: this.launchTemplate,
    }));
  }

  get launchTemplate(): ec2.LaunchTemplate {
    return (this._launchTemplate ??= this.createLaunchTemplate());
  }

  private createLaunchTemplate(): ec2.LaunchTemplate {
    const instanceType = new ec2.InstanceType(this.props.instanceType);
    const hardwareType =
      instanceType.architecture === ec2.InstanceArchitecture.ARM_64
        ? ecs.AmiHardwareType.ARM
        : ecs.AmiHardwareType.STANDARD;
    const name = this.qualifyName("LaunchTemplate");
    return new ec2.LaunchTemplate(this, name, {
      launchTemplateName: name,
      instanceType,
      machineImage: ecs.EcsOptimizedImage.amazonLinux2023(hardwareType),
      securityGroup: this.instanceSecurityGroup,
      spotOptions: {
        maxPrice: 0.05,
        interruptionBehavior: ec2.SpotInstanceInterruption.TERMINATE,
      },
      detailedMonitoring: false,
      requireImdsv2: true,
      role: this.instanceRole,
      userData: ec2.UserData.forLinux(),
    });
  }

  private scheduleTimes(): [string, string] {
    if (!this.props.startTime || !this.props.stopTime) {
      throw new Error("autoStart requires startTime and stopTime");
    }
    return [this.props.startTime, this.props.stopTime];
  }

  private createAsgScheduledActions(): void {
    const [startTime, stopTime] = this.scheduleTimes();

    new autoscaling.ScheduledAction(this, this.qualifyName("AsgStartAction"), {
      autoScalingGroup: this.asg,
      schedule: autoscaling.Schedule.expression(startTime),
      desiredCapacity: 1,
    });

    new autoscaling.ScheduledAction(this, this.qualifyName("AsgStopAction"), {
      autoScalingGroup: this.asg,
      schedule: autoscaling.Schedule.expression(stopTime),
      desiredCapacity: 0,
    });
  }

  private createFargateScheduledActions(): void {
    const [startTime, stopTime] = this.scheduleTimes();
    if (!this.scalableTask) {
      throw new Error("Fargate scheduled actions require a Fargate service");
    }

    this.scalableTask.scaleOnSchedule(this.qualifyName("FargateStartAction"), {
      schedule: toCwCron(startTime),
      minCapacity: 1,
      maxCapacity: 1,
    });

    this.scalableTask.scaleOnSchedule(this.qualifyName("FargateStopAction"), {
      schedule: toCwCron(stopTime),
      minCapacity: 0,
      maxCapacity: 0,
    });
  }

  get efsSecurityGroup(): ec2.SecurityGroup {
    return (this._efsSecurityGroup ??= this.createEfsSecurityGroup());
  }

  private createEfsSecurityGroup(): ec2.SecurityGroup {
    const name = this.qualifyName("EfsSecurityGroup");
    const sg = new ec2.SecurityGroup(this, name, {
      securityGroupName: name,
      vpc: this.vpc,
      description: `${name} security group`,
      allowAllOutbound: true,
    });

    sg.addIngressRule(
      ec2.Peer.securityGroupId(this.instanceSecurityGroup.securityGroupId),
      ec2.Port.tcp(2049),
    );
    return sg;
  }

  get instanceRole(): iam.Role {
    return (this._instanceRole ??= new iam.Role(this, this.qualifyName("InstanceRole"), {
      assumedBy: new iam.ServicePrincipal("ec2.amazonaws.com"),
    }));
  }

  get instanceSecurityGroup(): ec2.SecurityGroup {
    return (this._instanceSecurityGroup ??= this.createInstanceSecurityGroup());
  }

  private createInstanceSecurityGroup(): ec2.SecurityGroup {
    const name = this.qualifyName("Game");
    const sg = new ec2.SecurityGroup(this, name, {
      securityGroupName: name,
      vpc: this.vpc,
      description: `${name} security group`,
      allowAllOutbound: true,
    });

    sg.addIngressRule(
      ec2.Peer.anyIpv4(),
      ec2.Port.icmpPing(),
      `${this.props.name} ICMP from anywhere`,
    );

    for (const port of this.props.ports) {
      const ec2Port =
        port.portType === "tcp" ? ec2.Port.tcp(port.number) : ec2.Port.udp(port.number);
      sg.addIngressRule(
        ec2.Peer.anyIpv4(),
        ec2Port,
        `${this.props.name} port ${port.portType}/${port.number} from anywhere`,
      );
    }

    if (this.props.instanceConnect) {
      const prefixList = ec2.PrefixList.fromLookup(this, "Ec2InstanceConnectPrefixList", {
        prefixListName: `com.amazonaws.${this.region}.ec2-instance-connect`,
      });
      sg.addIngressRule(
        ec2.Peer.prefixList(prefixList.prefixListId),
        ec2.Port.allTcp(),
        "SSH inbound from EC2 Instance Connect",
      );
    }
    return sg;
  }

  createGameService(): ecs.BaseService {
    this.createContainer();
    const name = `${this.props.name}${this.props.serviceType}Service`;

    if (this.props.serviceType === "EC2") {
      const service = new ecs.Ec2Service(this, name, {
        serviceName: name,
        cluster: this.cluster,
        taskDefinition: this.task,
        desiredCount: 1,
        minHealthyPercent: 0,
      });
      service.autoScaleTaskCount({ maxCapacity: 1, minCapacity: 1 });
      return service;
    }

    const service = new ecs.FargateService(this, name, {
      serviceName: name,
      cluster: this.cluster,
      taskDefinition: this.task,
      desiredCount: 0,
      minHealthyPercent: 0,
      assignPublicIp: true,
      securityGroups: [this.instanceSecurityGroup],
      capacityProviderStrategies: [{ capacityProvider: "FARGATE_SPOT", weight: 1 }],
    });
    this.scalableTask = service.autoScaleTaskCount({ maxCapacity: 1, minCapacity: 0 });
    if (this.props.webhookEnabled) {
      this.setupDesiredCountSsm(service);
    }
    return service;
  }

  private setupDesiredCountSsm(service: ecs.FargateService): void {
    // Embed the deployed desired count so a deploy never resets a running server to 0.
    const desiredCount = ssm.StringParameter.valueFromLookup(this, this.desiredCountSsmPath);
    (service.node.defaultChild as ecs.CfnService).addPropertyOverride(
      "DesiredCount",
      /^\d+$/.test(desiredCount) ? Number(desiredCount) : 0,
    );
  }

  protected createContainer(): ecs.ContainerDefinition {
    const container = this.task.addContainer(`${this.props.name}Container`, {
      image: ecs.ContainerImage.fromRegistry(this.props.containerImage),
      essential: true,
      logging: ecs.LogDrivers.awsLogs({
        streamPrefix: this.props.name,
        logRetention: logs.RetentionDays.ONE_WEEK,
      }),
      cpu: 2048,
      memoryLimitMiB: this.props.maxMibMemory,
      environment: this.props.environment,
    });

    for (const port of this.props.ports) {
      container.addPortMappings({
        containerPort: port.number,
        hostPort: port.number,
        protocol: port.portType === "tcp" ? ecs.Protocol.TCP : ecs.Protocol.UDP,
      });
    }

    container.addMountPoints({
      containerPath: this.props.containerPath,
      sourceVolume: this.ecsVolume.name,
      readOnly: false,
    });
    return container;
  }

  get task(): ecs.TaskDefinition {
    return (this._task ??= this.createTask());
  }

  private createTask(): ecs.TaskDefinition {
    const name = this.qualifyName("TaskDef");
    if (this.props.serviceType === "EC2") {
      return new ecs.Ec2TaskDefinition(this, name, {
        volumes: [this.ecsVolume],
        networkMode: ecs.NetworkMode.HOST,
      });
    }
    return new ecs.FargateTaskDefinition(this, name, {
      cpu: 2048,
      memoryLimitMiB: this.props.maxMibMemory,
      volumes: [this.ecsVolume],
    });
  }

  get fileSystem(): efs.FileSystem {
    return (this._fileSystem ??= this.createFileSystem());
  }

  private createFileSystem(): efs.FileSystem {
    const name = this.qualifyName("Efs");
    const fileSystem = new efs.FileSystem(this, name, {
      fileSystemName: name,
      vpc: this.vpc,
      lifecyclePolicy: efs.LifecyclePolicy.AFTER_7_DAYS,
      outOfInfrequentAccessPolicy: efs.OutOfInfrequentAccessPolicy.AFTER_1_ACCESS,
      performanceMode: efs.PerformanceMode.GENERAL_PURPOSE,
      throughputMode: efs.ThroughputMode.BURSTING,
      securityGroup: this.efsSecurityGroup,
    });
    fileSystem.addAccessPoint(name, { path: "/" });

    const plan = new backup.BackupPlan(this, this.qualifyName("Backup"), {
      backupPlanRules: [
        new backup.BackupPlanRule({
          scheduleExpression: events.Schedule.cron({
            minute: "0",
            hour: "9",
            weekDay: "SAT,SUN,MON",
          }),
          moveToColdStorageAfter: Duration.days(14),
          deleteAfter: Duration.days(104),
        }),
      ],
    });
    plan.addSelection(this.qualifyName("Selection"), {
      resources: [backup.BackupResource.fromEfsFileSystem(fileSystem)],
    });

    return fileSystem;
  }

  get ecsVolume(): ecs.Volume {
    return (this._ecsVolume ??= {
      name: this.qualifyName("Volume"),
      efsVolumeConfiguration: {
        fileSystemId: this.fileSystem.fileSystemId,
        rootDirectory: "/",
        transitEncryption: "ENABLED",
      },
    });
  }

  private get ecsTaskRule(): events.Rule {
    return (this._ecsTaskRule ??= new events.Rule(
      this,
      this.qualifyName("EcsRunningTaskRule"),
      {
        ruleName: this.qualifyName("EcsRunningTaskRule"),
        eventPattern: {
          source: ["aws.ecs"],
          detailType: ["ECS Task State Change"],
          detail: {
            desiredStatus: ["RUNNING"],
            lastStatus: ["RUNNING"],
            clusterArn: [this.cluster.clusterArn],
          },
        },
      },
    ));
  }

  get hostedZone(): route53.IHostedZone {
    if (!this.props.hostedZoneId) {
      throw new Error("hostedZoneId is required when domainName is set");
    }
    return (this._hostedZone ??= route53.HostedZone.fromHostedZoneId(
      this,
      "HostedZone",
      this.props.hostedZoneId,
    ));
  }

  get containerInstancesArn(): string {
    return Stack.of(this).formatArn({
      service: "ecs",
      resource: "container-instance",
      resourceName: `${this.cluster.clusterName}/*`,
    });
  }

  get hostname(): string {
    return (this.props.hostname ?? this.props.name).toLowerCase();
  }

  get fqdn(): string {
    if (!this.props.domainName) {
      throw new Error("domainName is required to build the fqdn");
    }
    return `${this.hostname}.${this.props.domainName}`;
  }

  private get desiredCountSsmPath(): string {
    return `/${this.props.name.toLowerCase()}/desired-count`;
  }

  private get desiredCountSsmArn(): string {
    return Stack.of(this).formatArn({
      service: "ssm",
      resource: "parameter",
      resourceName: `${this.props.name.toLowerCase()}/desired-count`,
    });
  }

  private createPythonFunction(
    name: string,
    handler: string,
    props: {
      initialPolicy: iam.PolicyStatement[];
      environment: Record<string, string>;
      timeout: Duration;
    },
  ): PythonFunction {
    return new PythonFunction(this, name, {
      functionName: name,
      rootDir: LAMBDA_ROOT,
      index: LAMBDA_INDEX,
      handler,
      runtime: lambda.Runtime.PYTHON_3_14,
      architecture: lambda.Architecture.ARM_64,
      bundling: { assetExcludes: LAMBDA_EXCLUDES },
      initialPolicy: props.initialPolicy,
      environment: props.environment,
      timeout: props.timeout,
      logGroup: new logs.LogGroup(this, `${name}LogGroup`, {
        logGroupName: `/${this.props.name.toLowerCase()}/${name}`,
        retention: logs.RetentionDays.ONE_WEEK,
      }),
    });
  }

  createDnsUpdateLambda(): PythonFunction {
    const name = this.qualifyName("DnsUpdateLambda");
    const fn = this.createPythonFunction(name, "ecs_update_r53_handler", {
      initialPolicy: [
        r53UpdatePolicy([this.hostedZone.hostedZoneArn]),
        ec2InstancesRead(["*"]),
        ecsClusterReadPolicy([
          this.cluster.clusterArn,
          this.service.serviceArn,
          this.containerInstancesArn,
        ]),
      ],
      environment: {
        HOSTNAME: this.hostname,
        HOSTED_ZONE: this.hostedZone.hostedZoneArn,
      },
      timeout: Duration.minutes(1),
    });

    this.ecsTaskRule.addTarget(new targets.LambdaFunction(fn));
    return fn;
  }

  createWebhookLambda(): PythonFunction {
    const name = this.qualifyName("WebhookLambda");
    const lowerName = this.props.name.toLowerCase();
    const ssmTokenPath = `/${lowerName}/webhook-token`;
    // SSM parameter ARNs omit the leading slash.
    const ssmTokenArn = Stack.of(this).formatArn({
      service: "ssm",
      resource: "parameter",
      resourceName: `${lowerName}/webhook-token`,
    });

    const fn = this.createPythonFunction(name, "ecs_webhook_handler", {
      initialPolicy: [
        ssmGetParameterPolicy([ssmTokenArn]),
        ecsClusterUpdatePolicy([this.service.serviceArn]),
        ecsClusterReadPolicy([this.cluster.clusterArn, this.service.serviceArn]),
        ssmPutParameterPolicy([this.desiredCountSsmArn]),
      ],
      environment: {
        ECS_CLUSTER_ARN: this.cluster.clusterArn,
        ECS_SERVICE_NAME: this.service.serviceName,
        WEBHOOK_TOKEN_SSM_PATH: ssmTokenPath,
        DESIRED_COUNT_SSM_PATH: this.desiredCountSsmPath,
      },
      timeout: Duration.seconds(30),
    });

    const url = fn.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.NONE });

    new ssm.StringParameter(this, this.qualifyName("WebhookUrlParam"), {
      parameterName: `/${lowerName}/webhook-url`,
      stringValue: url.url,
    });

    return fn;
  }

  get taskCountLambda(): PythonFunction {
    if (!this._taskCountLambda) {
      const name = this.qualifyName("TaskCountLambda");
      this._taskCountLambda = this.createPythonFunction(name, "ecs_desired_task_count_handler", {
        initialPolicy: [ecsClusterUpdatePolicy([this.service.serviceArn])],
        environment: {
          ECS_CLUSTER_ARN: this.cluster.clusterArn,
          ECS_SERVICE_NAME: this.service.serviceName,
        },
        timeout: Duration.seconds(30),
      });
    }
    return this._taskCountLambda;
  }
}
