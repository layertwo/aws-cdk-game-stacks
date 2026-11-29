import { Duration, StackProps } from "aws-cdk-lib";
import * as cw from "aws-cdk-lib/aws-cloudwatch";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as sns from "aws-cdk-lib/aws-sns";
import * as snsSubscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import {
  CustomMetricGroup,
  CustomThreshold,
  MonitoringFacade,
  SnsAlarmActionStrategy,
} from "cdk-monitoring-constructs";
import { Construct } from "constructs";

import { GameProperties } from "../config";
import { GameStack } from "./game-stack";

export class MinecraftStack extends GameStack {
  readonly topic: sns.Topic;

  constructor(scope: Construct, props: GameProperties, stackProps?: StackProps) {
    super(scope, props, stackProps);
    this.addMetricToTaskRole();
    this.topic = this.createAlarmTopic();
    this.createMonitoring();
  }

  private addMetricToTaskRole(): void {
    this.task.addToTaskRolePolicy(
      new iam.PolicyStatement({ actions: ["cloudwatch:PutMetricData"], resources: ["*"] }),
    );
  }

  private get dimensionsMap(): Record<string, string> {
    return { Server: this.props.name.toLowerCase() };
  }

  private mcMetric(metricName: string): cw.Metric {
    return new cw.Metric({
      namespace: "Minecraft",
      metricName,
      dimensionsMap: this.dimensionsMap,
      statistic: "Maximum",
      period: Duration.minutes(1),
    });
  }

  private javaMetric(metricName: string): cw.Metric {
    return new cw.Metric({
      namespace: "Java",
      metricName,
      dimensionsMap: this.dimensionsMap,
      statistic: "Maximum",
      period: Duration.minutes(1),
    });
  }

  private createAlarmTopic(): sns.Topic {
    const topic = new sns.Topic(this, this.qualifyName("WatchdogTopic"));
    topic.addSubscription(new snsSubscriptions.LambdaSubscription(this.taskCountLambda));
    return topic;
  }

  private createMonitoring(): MonitoringFacade {
    const facade = new MonitoringFacade(this, `${this.props.name}-Monitoring-Dashboard`, {
      alarmFactoryDefaults: {
        alarmNamePrefix: this.props.name,
        actionsEnabled: true,
      },
    });

    if (this.props.serviceType === "Fargate") {
      facade.addLargeHeader("ECS (Fargate) Infrastructure");
      facade.monitorSimpleFargateService({
        fargateService: this.service as ecs.FargateService,
      });
    } else {
      facade.addLargeHeader("ECS (EC2) Infrastructure");
      facade.monitorSimpleEc2Service({ ec2Service: this.service as ecs.Ec2Service });
    }

    const playerAlarm: CustomThreshold = {
      threshold: 0,
      comparisonOperator: cw.ComparisonOperator.LESS_THAN_OR_EQUAL_TO_THRESHOLD,
      evaluationPeriods: this.props.idleShutdownMinutes,
      datapointsToAlarm: this.props.idleShutdownMinutes,
      treatMissingDataOverride: cw.TreatMissingData.BREACHING,
      actionOverride: new SnsAlarmActionStrategy({ onAlarmTopic: this.topic }),
    };

    facade.addLargeHeader("Gameplay");
    facade.monitorCustom({
      alarmFriendlyName: "Players",
      metricGroups: [
        {
          title: "Player Count",
          metrics: [
            {
              metric: this.mcMetric("OnlinePlayers"),
              alarmFriendlyName: "Online-Count-0",
              addAlarm: { Warning: playerAlarm },
            },
          ],
        },
        {
          title: "Player Activity",
          metrics: [
            this.mcMetric("PlayerInteractions"),
            this.mcMetric("PlayerExperienceChanges"),
            this.mcMetric("PlayerDropItems"),
            this.mcMetric("ProjectilesLaunched"),
          ],
        },
        {
          title: "Inventory",
          metrics: [
            this.mcMetric("InventoriesOpened"),
            this.mcMetric("InventoriesClosed"),
            this.mcMetric("InventoryClicks"),
            this.mcMetric("InventoryDrags"),
          ],
        },
      ] as CustomMetricGroup[],
    });

    facade.monitorCustom({
      alarmFriendlyName: "World",
      metricGroups: [
        {
          title: "Ticks",
          metrics: [this.mcMetric("TicksPerSecond"), this.mcMetric("MaxTickTime")],
        },
        {
          title: "Chunks",
          metrics: [
            this.mcMetric("ChunksLoaded"),
            this.mcMetric("ChunksPopulated"),
            this.mcMetric("StructuresGrown"),
          ],
        },
        {
          title: "Entities",
          metrics: [this.mcMetric("CreaturesSpawned"), this.mcMetric("EntityDeaths")],
        },
        {
          title: "Items",
          metrics: [this.mcMetric("ItemsSpawned"), this.mcMetric("ItemsDespawned")],
        },
      ] as CustomMetricGroup[],
    });

    facade.addLargeHeader("JVM Health");
    facade.monitorCustom({
      alarmFriendlyName: "JVM",
      metricGroups: [
        {
          title: "Heap Memory",
          metrics: [
            this.javaMetric("HeapUsedSize"),
            this.javaMetric("HeapMaxSize"),
            this.javaMetric("HeapFreeSize"),
            this.javaMetric("HeapSize"),
          ],
        },
        {
          title: "CPU",
          metrics: [this.javaMetric("ProcessCpuLoad"), this.javaMetric("SystemCpuLoad")],
        },
        {
          title: "Threads / IO",
          metrics: [
            this.javaMetric("Threads"),
            this.javaMetric("OpenFileDescriptors"),
            this.javaMetric("MaxFileDescriptors"),
          ],
        },
        {
          title: "Garbage Collection",
          metrics: [this.javaMetric("GarbageCollections"), this.javaMetric("GarbageCollectionTime")],
        },
      ] as CustomMetricGroup[],
    });

    return facade;
  }
}
