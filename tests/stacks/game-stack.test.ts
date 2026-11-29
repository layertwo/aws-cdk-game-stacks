import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { GameProperties } from "../../cdk/config";
import { GameStack } from "../../cdk/stacks/game-stack";

function build(): GameStack {
  const app = new App();
  const props = new GameProperties({
    name: "TestGame",
    containerImage: "foobar-container/latest",
    containerPath: "/data",
    ports: [
      { number: 80, portType: "tcp" },
      { number: 53, portType: "udp" },
    ],
    environment: { FOO: "BAR" },
    autoStart: true,
    startTime: "0 23 * * FRI",
    stopTime: "0 6 * * MON",
    instanceType: "t4g.large",
  });
  return new GameStack(app, props, {
    env: { account: "000000000000", region: "us-west-1" },
  });
}

test("stack name", () => {
  expect(build().stackName).toBe("TestgameStack");
});

test("core resources", () => {
  const t = Template.fromStack(build());
  t.resourceCountIs("AWS::EC2::VPC", 1);
  t.resourceCountIs("AWS::AutoScaling::AutoScalingGroup", 1);
  t.resourceCountIs("AWS::ECS::Service", 1);
  t.resourceCountIs("AWS::EFS::FileSystem", 1);
});

test("auto start creates two scheduled actions", () => {
  Template.fromStack(build()).resourceCountIs("AWS::AutoScaling::ScheduledAction", 2);
});

test("imdsv2 and arm spot launch template", () => {
  Template.fromStack(build()).hasResourceProperties("AWS::EC2::LaunchTemplate", {
    LaunchTemplateData: Match.objectLike({
      MetadataOptions: { HttpTokens: "required" },
      InstanceType: "t4g.large",
    }),
  });
});

test("game ports are open", () => {
  Template.fromStack(build()).hasResourceProperties("AWS::EC2::SecurityGroup", {
    SecurityGroupIngress: Match.arrayWith([
      Match.objectLike({ FromPort: 80, IpProtocol: "tcp" }),
      Match.objectLike({ FromPort: 53, IpProtocol: "udp" }),
    ]),
  });
});

test("no webhook or dns lambdas without domain or webhook", () => {
  const t = Template.fromStack(build());
  t.resourceCountIs("AWS::Lambda::Url", 0);
  const names = Object.values(t.toJSON().Resources)
    .filter((r: any) => r.Type === "AWS::Lambda::Function")
    .map((r: any) => r.Properties?.FunctionName);
  expect(names).not.toContain("TestGameWebhookLambda");
  expect(names).not.toContain("TestGameDnsUpdateLambda");
});

test("game tag", () => {
  Template.fromStack(build()).hasResourceProperties("AWS::EFS::FileSystem", {
    FileSystemTags: Match.arrayWith([{ Key: "game", Value: "testgame" }]),
  });
});
