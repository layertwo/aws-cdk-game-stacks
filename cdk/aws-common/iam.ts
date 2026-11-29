import { Effect, PolicyStatement } from "aws-cdk-lib/aws-iam";

/** Create policy to read details about cluster and service */
export function ecsClusterReadPolicy(resources: string[]): PolicyStatement {
  return new PolicyStatement({
    effect: Effect.ALLOW,
    actions: [
      "ecs:ListClusters",
      "ecs:DescribeClusters",
      "ecs:ListTasks",
      "ecs:DescribeTasks",
      "ecs:ListServices",
      "ecs:DescribeServices",
      "ecs:DescribeContainerInstances",
      "ecs:DescribeTaskDefinition",
    ],
    resources,
  });
}

/** Allow service to update cluster */
export function ecsClusterUpdatePolicy(resources: string[]): PolicyStatement {
  return new PolicyStatement({
    effect: Effect.ALLOW,
    actions: ["ecs:UpdateService"],
    resources,
  });
}

/** Policy for reading ENI information */
export function ec2InstancesRead(resources: string[]): PolicyStatement {
  return new PolicyStatement({
    effect: Effect.ALLOW,
    actions: ["ec2:DescribeInstances", "ec2:DescribeNetworkInterfaces"],
    resources,
  });
}

/** Create statement for updating DNS */
export function r53UpdatePolicy(resources: string[]): PolicyStatement {
  return new PolicyStatement({
    effect: Effect.ALLOW,
    actions: [
      "route53:GetHostedZone",
      "route53:ChangeResourceRecordSets",
      "route53:ListHostedZones",
    ],
    resources,
  });
}

/** Allow reading SSM parameters (including SecureString with aws/ssm key) */
export function ssmGetParameterPolicy(resources: string[]): PolicyStatement {
  return new PolicyStatement({
    effect: Effect.ALLOW,
    actions: ["ssm:GetParameter"],
    resources,
  });
}

/** Allow writing SSM parameters */
export function ssmPutParameterPolicy(resources: string[]): PolicyStatement {
  return new PolicyStatement({
    effect: Effect.ALLOW,
    actions: ["ssm:PutParameter"],
    resources,
  });
}
