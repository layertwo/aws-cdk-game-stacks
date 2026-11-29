import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { GithubOidcStack } from "../../cdk/stacks/github-oidc-stack";

function createApp(): App {
  return new App({ context: { "@aws-cdk/core:enablePartitionLiterals": true } });
}

test("github oidc stack synth", () => {
  const stack = new GithubOidcStack(createApp(), "TestGithubStack", {
    githubOrg: "layertwo",
    githubRepo: "aws-cdk-game-stacks",
    env: { account: "000000000000", region: "us-west-1" },
  });

  Template.fromStack(stack).hasResourceProperties("AWS::IAM::Role", {
    RoleName: "GitHubActionsDeployRole",
    AssumeRolePolicyDocument: {
      Statement: [
        {
          Action: "sts:AssumeRoleWithWebIdentity",
          Condition: {
            StringLike: {
              "token.actions.githubusercontent.com:sub": "repo:layertwo/aws-cdk-game-stacks:*",
            },
          },
          Effect: "Allow",
          Principal: { Federated: { Ref: Match.stringLikeRegexp("GitHubOidcProvider.*") } },
        },
      ],
      Version: "2012-10-17",
    },
  });
});

test("branch scoped trust policy", () => {
  const stack = new GithubOidcStack(createApp(), "TestGithubStack", {
    githubOrg: "layertwo",
    githubRepo: "aws-cdk-game-stacks",
    githubBranch: "mainline",
    env: { account: "000000000000", region: "us-west-1" },
  });

  Template.fromStack(stack).hasResourceProperties("AWS::IAM::Role", {
    AssumeRolePolicyDocument: {
      Statement: [
        Match.objectLike({
          Condition: {
            StringLike: {
              "token.actions.githubusercontent.com:sub":
                "repo:layertwo/aws-cdk-game-stacks:ref:refs/heads/mainline",
            },
          },
        }),
      ],
    },
  });
});
