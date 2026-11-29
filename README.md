# AWS CDK Game Stacks

Infrastructure as Code for deploying containerized game servers on AWS using the AWS Cloud Development Kit (CDK) and TypeScript.

## Overview

This project provides reusable CDK stacks for deploying game servers (currently Minecraft) on AWS ECS. It is designed with cost optimization and automation in mind, featuring:

- **Cost-Optimized Infrastructure**: Spot instances with auto-scaling groups
- **Persistent Storage**: EFS with automated backups and lifecycle policies
- **Automated DNS**: Lambda-based Route53 updates when servers start
- **Scheduled Operations**: Optional auto-start/stop for cost savings
- **On-Demand Webhook**: Lambda Function URL to start/stop servers via HTTP
- **Extensible Architecture**: Base `GameStack` class for easy multi-game support
- **CI/CD Ready**: GitHub OIDC integration for secure deployments

## Architecture

### Core Components

- **ECS Cluster**: Runs containerized game servers on EC2 or Fargate
- **Auto Scaling Group**: Manages spot instances with capacity rebalancing
- **EFS Storage**: Persistent game data with automated backups
- **Lambda Functions**: DNS automation and operational tasks
- **EventBridge**: Event-driven automation for server lifecycle
- **Route53**: Automatic DNS updates when servers start

### Stack Inheritance Pattern

The project uses a base `GameStack` class that provides common infrastructure:
- VPC with public subnets
- ECS cluster with ASG capacity provider
- EFS file system with backup plan
- Security groups and IAM roles
- Optional scheduled start/stop
- Optional DNS automation

Game-specific stacks (e.g., `MinecraftStack`) extend `GameStack` and customize as needed.

### Reusable Constructs

The app uses [`@layertwo/cdk-constructs`](https://github.com/layertwo/cdk-constructs):

- `PythonFunction` bundles each `lambda/` handler with `uv` inside Docker, with source-hash caching.
- `GitHubOidcRole` creates the GitHub Actions OIDC provider and deploy role.
- `layertwoDefaults()` registers secure defaults for buckets, tables, log groups, keys and distributions.

## Prerequisites

- Node.js 22 or newer
- Docker (Lambda functions are bundled at synth time)
- AWS CLI configured with appropriate credentials
- [uv](https://docs.astral.sh/uv/) for Lambda development

The CDK CLI is installed as a project dependency; use `npx cdk`.

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure AWS Environment

```bash
export CDK_DEFAULT_ACCOUNT="your-account-id"
export CDK_DEFAULT_REGION="ca-central-1"
```

### 3. Bootstrap CDK (first time only)

```bash
npx cdk bootstrap
```

### 4. Deploy

```bash
# Preview changes
npx cdk diff

# Deploy all stacks
npx cdk deploy --all

# Deploy specific stack
npx cdk deploy MinecraftStack
```

## Configuration

Game configurations are defined in `cdk/config/` using the `GameProperties` class:

```ts
import { GameProperties } from "./cdk/config";

export const GAME_PROPS = new GameProperties({
  name: "Minecraft",
  containerImage: "itzg/minecraft-server:java21",
  containerPath: "/data",
  serviceType: "Fargate",
  ports: [{ portType: "tcp", number: 25565 }],
  environment: {
    TYPE: "PAPER",
    VERSION: "1.20.4",
  },
  autoStart: false,
  startTime: "0 23 * * FRI", // Friday 3PM PST
  stopTime: "0 6 * * MON", // Sunday 10PM PST
  domainName: "g.example.com",
  hostedZoneId: "Z0123456789ABCDEFGHIJ",
  instanceType: "t4g.large",
  maxMibMemory: 6144,
});
```

### Adding a New Game

1. Create a config file in `cdk/config/your-game.ts` with a `GameProperties` instance.
2. Create a stack class in `cdk/stacks/your-game-stack.ts` extending `GameStack`.
3. Instantiate the stack in `app.ts`.

## Project Structure

```
.
├── app.ts                    # CDK app entry point
├── cdk/
│   ├── config/              # Game configurations and image pins
│   ├── aws-common/          # Shared IAM policy helpers
│   └── stacks/              # CDK stack definitions
│       ├── game-stack.ts
│       ├── minecraft-stack.ts
│       └── github-oidc-stack.ts
├── lambda/                   # Python handlers (uv project)
└── tests/                    # Jest tests
```

## Development

### Code Quality

```bash
# Typecheck
npm run typecheck

# Format check
npm run format:check
```

### Testing

```bash
# Run all tests
npm test

# If Docker is not running, use podman
CDK_DOCKER=podman npm test
```

Minimum test coverage: 50%

The Minecraft stack tests bundle the Lambda assets, so the first run takes longer.

### CDK Commands

```bash
# Synthesize CloudFormation templates
npx cdk synth

# View differences between deployed and local
npx cdk diff

# Deploy stacks
npx cdk deploy --all

# Destroy stacks
npx cdk destroy --all

# List all stacks
npx cdk list
```

## Cost Optimization

- **Spot Instances**: Up to 90% savings vs on-demand pricing
- **Scheduled Scaling**: Auto-stop during off-hours
- **EFS Lifecycle**: Automatic transition to Infrequent Access after 7 days
- **Elastic Throughput**: EFS scales automatically, pay only for what you use
- **ARM Architecture**: t4g instances offer better price-performance

## Security

- **IMDSv2**: Required on all EC2 instances
- **Security Groups**: Minimal ingress rules, game ports only
- **IAM Roles**: Least-privilege policies for Lambda and EC2
- **EFS Encryption**: Transit encryption enabled
- **GitHub OIDC**: No long-lived AWS credentials in CI/CD

## Monitoring

- **CloudWatch Logs**: Centralized logging for Lambda and ECS
- **ECS Task Events**: Automated DNS updates on task state changes
- **Auto Scaling Metrics**: Track capacity and spot interruptions

## On-Demand Webhook

The stack exposes a Lambda Function URL that lets you start or stop the server on demand without AWS console access.

### Setup

Store a secret token in SSM (first time only):

```bash
aws ssm put-parameter \
  --name /minecraft/webhook-token \
  --type SecureString \
  --value <your-secret-token>
```

### Usage

**Start the server:**

```bash
curl -X POST \
  -H "x-webhook-token: <your-secret-token>" \
  -H "Content-Type: application/json" \
  <lambda-function-url> \
  -d '{"action":"start"}'
```

**Stop the server:**

```bash
curl -X POST \
  -H "x-webhook-token: <your-secret-token>" \
  -H "Content-Type: application/json" \
  <lambda-function-url> \
  -d '{"action":"stop"}'
```

The Lambda Function URL is output by CDK after deployment. Successful responses return `{"status": "ok", "desired_count": 1}` (start) or `{"status": "ok", "desired_count": 0}` (stop).

## Troubleshooting

### Server Won't Start

Check ECS task logs:
```bash
aws ecs describe-tasks --cluster MinecraftCluster --tasks <task-id>
```

### DNS Not Updating

Check Lambda logs:
```bash
aws logs tail /minecraft/MinecraftDnsUpdateLambda --follow
```

### Spot Instance Interrupted

The ASG will automatically launch a replacement instance. Game data persists on EFS.

## Contributing

1. Follow the existing code structure and patterns
2. Maintain test coverage above 50%
3. Run `npm run typecheck` and `npm test` before committing
4. Use conventional commit messages

## License

Apache-2.0

## Author

Lucas Messenger ([@layertwo](https://github.com/layertwo))
