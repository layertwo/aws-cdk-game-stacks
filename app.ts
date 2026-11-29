import { App } from "aws-cdk-lib";
import { layertwoDefaults } from "@layertwo/cdk-constructs";
import { MINECRAFT_PROPS } from "./cdk/config/minecraft";
import { GithubOidcStack } from "./cdk/stacks/github-oidc-stack";
import { MinecraftStack } from "./cdk/stacks/minecraft-stack";

const app = new App({ propertyInjectors: layertwoDefaults() });
const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT ?? "000000000000",
  region: process.env.CDK_DEFAULT_REGION ?? "ca-central-1",
};

new GithubOidcStack(app, "GithubOidcStack", {
  githubOrg: "layertwo",
  githubRepo: "aws-cdk-game-stacks",
  env,
});
new MinecraftStack(app, MINECRAFT_PROPS, { env });
