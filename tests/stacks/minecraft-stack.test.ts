import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { GameProperties } from "../../cdk/config";
import { MinecraftStack } from "../../cdk/stacks/minecraft-stack";

jest.setTimeout(600_000);

const ENV = { account: "000000000000", region: "us-west-1" };

function build(props: GameProperties): Template {
  const app = new App();
  return Template.fromStack(new MinecraftStack(app, props, { env: ENV }));
}

function fargateProps(): GameProperties {
  return new GameProperties({
    name: "TestGame",
    containerImage: "foobar-container/latest",
    containerPath: "/data",
    serviceType: "Fargate",
    ports: [{ number: 80, portType: "tcp" }],
    environment: { FOO: "BAR" },
    domainName: "example.com",
    hostedZoneId: "Z00000000000000000000",
    maxMibMemory: 4096,
  });
}

function webhookProps(): GameProperties {
  return new GameProperties({
    name: "TestGame",
    containerImage: "foobar-container/latest",
    containerPath: "/data",
    serviceType: "Fargate",
    ports: [{ number: 80, portType: "tcp" }],
    environment: { FOO: "BAR" },
    domainName: "example.com",
    hostedZoneId: "Z00000000000000000000",
    webhookEnabled: true,
    idleShutdownMinutes: 20,
    maxMibMemory: 4096,
  });
}

let fargateTemplate: Template;
let webhookTemplate: Template;

beforeAll(() => {
  fargateTemplate = build(fargateProps());
  webhookTemplate = build(webhookProps());
});

test("minecraft fargate no asg", () => {
  fargateTemplate.resourceCountIs("AWS::AutoScaling::AutoScalingGroup", 0);
});

test("minecraft fargate single service", () => {
  fargateTemplate.resourceCountIs("AWS::ECS::Service", 1);
});

test("minecraft fargate service public ip and sg", () => {
  fargateTemplate.hasResourceProperties("AWS::ECS::Service", {
    CapacityProviderStrategy: Match.arrayWith([
      Match.objectLike({ CapacityProvider: "FARGATE_SPOT" }),
    ]),
    NetworkConfiguration: {
      AwsvpcConfiguration: {
        AssignPublicIp: "ENABLED",
        SecurityGroups: Match.arrayWith([Match.objectLike({ "Fn::GetAtt": Match.anyValue() })]),
      },
    },
  });
});

test("webhook not created when disabled", () => {
  fargateTemplate.resourceCountIs("AWS::Lambda::Url", 0);
});

test("webhook lambda created", () => {
  webhookTemplate.hasResourceProperties("AWS::Lambda::Function", {
    FunctionName: "TestGameWebhookLambda",
  });
});

test("webhook function url created", () => {
  webhookTemplate.resourceCountIs("AWS::Lambda::Url", 1);
  webhookTemplate.hasResourceProperties("AWS::Lambda::Url", { AuthType: "NONE" });
});

test("webhook url stored in ssm", () => {
  webhookTemplate.hasResourceProperties("AWS::SSM::Parameter", {
    Name: "/testgame/webhook-url",
    Type: "String",
  });
});

test("watchdog alarm created", () => {
  webhookTemplate.resourceCountIs("AWS::CloudWatch::Alarm", 1);
  webhookTemplate.hasResourceProperties("AWS::CloudWatch::Alarm", {
    Namespace: "Minecraft",
    MetricName: "OnlinePlayers",
    Statistic: "Maximum",
    Period: 60,
    EvaluationPeriods: 20,
    DatapointsToAlarm: 20,
    Threshold: 0,
    TreatMissingData: "breaching",
    Dimensions: Match.arrayWith([{ Name: "Server", Value: "testgame" }]),
  });
});

test("watchdog sns topic created", () => {
  webhookTemplate.resourceCountIs("AWS::SNS::Topic", 1);
});

test("watchdog task count lambda created", () => {
  webhookTemplate.hasResourceProperties("AWS::Lambda::Function", {
    FunctionName: "TestGameTaskCountLambda",
  });
});

test("minecraft fargate desired count override", () => {
  webhookTemplate.hasResourceProperties("AWS::ECS::Service", {
    DesiredCount: 0,
    CapacityProviderStrategy: Match.arrayWith([
      Match.objectLike({ CapacityProvider: "FARGATE_SPOT" }),
    ]),
  });
});

test("dns lambda handler and runtime", () => {
  fargateTemplate.hasResourceProperties("AWS::Lambda::Function", {
    FunctionName: "TestGameDnsUpdateLambda",
    Handler: "src.entrypoint.__init__.ecs_update_r53_handler",
    Runtime: "python3.14",
    Architectures: ["arm64"],
  });
});

test("webhook handler", () => {
  webhookTemplate.hasResourceProperties("AWS::Lambda::Function", {
    FunctionName: "TestGameWebhookLambda",
    Handler: "src.entrypoint.__init__.ecs_webhook_handler",
  });
});
