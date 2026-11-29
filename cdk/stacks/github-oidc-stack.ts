import { CfnOutput, Duration, Stack, StackProps } from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import { GitHubOidcRole } from "@layertwo/cdk-constructs";
import { Construct } from "constructs";

export interface GithubOidcStackProps extends StackProps {
  readonly githubOrg: string;
  readonly githubRepo: string;
  readonly githubEnvironment?: string;
  readonly githubBranch?: string;
}

export class GithubOidcStack extends Stack {
  readonly role: iam.Role;

  constructor(scope: Construct, id: string, props: GithubOidcStackProps) {
    super(scope, id, props);

    this.role = new GitHubOidcRole(this, "GitHubActionsRole", {
      owner: props.githubOrg,
      repo: props.githubRepo,
      environment: props.githubEnvironment,
      branch: props.githubBranch,
      roleName: "GitHubActionsDeployRole",
      maxSessionDuration: Duration.hours(1),
    });

    new CfnOutput(this, "GitHubActionsRoleArn", {
      value: this.role.roleArn,
      description:
        "ARN of the IAM role for GitHub Actions (add to GitHub secrets as AWS_ROLE_ARN)",
      exportName: "GitHubActionsRoleArn",
    });

    const provider = this.node.findChild(
      "GitHubOidcProvider",
    ) as iam.OpenIdConnectProvider;
    new CfnOutput(this, "GitHubOidcProviderArn", {
      value: provider.openIdConnectProviderArn,
      description: "ARN of the GitHub OIDC provider",
    });
  }
}
