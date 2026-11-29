# Agent Context Documentation

This document provides context for AI agents working on this project.

## Product Overview

AWS CDK infrastructure for deploying game servers on AWS using containerized workloads.

The project provides reusable CDK stacks that deploy game servers (currently Minecraft) on ECS with EC2 instances, including:
- Auto-scaling groups with spot instances for cost optimization
- EFS storage for persistent game data with automated backups
- Optional scheduled start/stop for cost savings
- DNS automation via Route53 and Lambda
- GitHub OIDC integration for CI/CD deployments

The architecture uses a base `GameStack` class that can be extended for specific games (e.g., `MinecraftStack`), making it easy to deploy different game servers with consistent infrastructure patterns.

## Technology Stack

### Core Technologies
- **Language**: TypeScript 6 (strict mode)
- **IaC Framework**: AWS CDK v2 (`aws-cdk-lib` 2.278)
- **Package Manager**: npm
- **Construct Library**: `@layertwo/cdk-constructs`
- **Cloud Provider**: AWS

### Key AWS Services
ECS (EC2 launch type and Fargate), EFS, Auto Scaling Groups, Lambda, Route53, EventBridge, CloudWatch, SNS, AWS Backup.

### Development Tools
- **Testing**: Jest 30 with ts-jest and CDK assertions (50% coverage gate)
- **Formatter**: Prettier (line width 100)
- **Runner**: `tsx` for `app.ts`
- **Lambda runtime**: Python 3.14, bundled from `lambda/` with `uv` inside Docker

### Common Commands

```bash
npm install          # Install dependencies
npm run typecheck    # tsc --noEmit
npm test             # Jest suite (needs Docker for Lambda bundling)
npm run format:check # Prettier check on TypeScript sources

npx cdk synth
npx cdk diff
npx cdk deploy --all
npx cdk destroy --all
```

If Docker is not running locally, point CDK at podman: `CDK_DOCKER=podman npm test`.

### Build Output
- CDK synthesized templates: `build/cdk.out/`
- Jest coverage: `coverage/`

## Project Structure

```
.
├── app.ts                     # CDK app entry point (App + both stacks)
├── cdk/
│   ├── config/
│   │   ├── index.ts           # GameProperties, GamePort, ServiceType, PortType
│   │   ├── images.ts          # Image pins (Renovate regex targets this file)
│   │   └── minecraft.ts       # MINECRAFT_PROPS and mod list
│   ├── aws-common/
│   │   └── iam.ts             # Reusable policy statements
│   └── stacks/
│       ├── game-stack.ts      # Base game server stack
│       ├── minecraft-stack.ts # Minecraft stack + monitoring
│       └── github-oidc-stack.ts
├── lambda/                    # Python handlers + uv project (do not port)
├── tests/
│   ├── config/                # Config unit tests
│   └── stacks/                # CDK assertion tests
├── cdk.json
├── jest.config.js
├── package.json
└── tsconfig.json
```

### Architecture Patterns

#### Stack Inheritance
- `GameStack` owns VPC, ECS cluster, ASG/launch template, EFS, task/service, lambdas.
- `MinecraftStack` extends it and adds the monitoring facade and watchdog topic.
- `GithubOidcStack` is independent and uses the library's `GitHubOidcRole`.

#### Configuration
- `GameProperties` is a class with runtime defaults, constructed with a props object.
- `ServiceType` and `PortType` are string unions (`"EC2" | "Fargate"`, `"tcp" | "udp"`).
- Game configs live in `cdk/config/` and are used in `app.ts`.

#### Naming Convention
- `qualifyName()` produces `{GameName}{ResourceType}` (e.g. `MinecraftVpc`).
- Construct IDs are load-bearing: they determine CloudFormation logical IDs. Never rename
  one without accepting resource replacement.

#### Resource Organization
- Lazy getters (`private _x?` + `get x()`) replace Python's `@cached_property`.
- IAM policy helpers live in `cdk/aws-common/`.
- The app registers `layertwoDefaults()` property injectors on the `App`.

#### Lambda Functions
- All functions use `PythonFunction` from `@layertwo/cdk-constructs`.
- `rootDir` is `lambda/`; `index` is `src/entrypoint/__init__.py`.
- Bundling runs `uv` inside Docker at synth time; keep `lambda/uv.lock` updated.
- Construct IDs, function names, handlers, runtime and log groups must stay stable.

#### Testing
- Tests mirror `cdk/` under `tests/`.
- Use CDK assertions (`Template.fromStack`) and assert exact resource properties/IDs.
- `tests/stacks/minecraft-stack.test.ts` needs Docker (Lambda bundling).
