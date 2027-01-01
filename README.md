# ECS + Dynatrace Demo

A Node.js/Express service with Terraform infrastructure for Amazon ECS on AWS Fargate, fronted by an Application Load Balancer and instrumented with Dynatrace OneAgent.

## Architecture

- **Application:** Express service in `app/`.
- **Container:** Docker image built from `app/dockerfile`.
- **Compute:** ECS cluster, Fargate task definition, and ECS service.
- **Networking:** VPC, public subnets, Internet Gateway, ALB, and security groups.
- **Registry:** Amazon ECR.
- **Observability:** Dynatrace OneAgent init container and a CloudWatch log group.
- **Secrets:** AWS Secrets Manager for Dynatrace configuration.

Infrastructure definitions are in `terraform/`. Applying them creates AWS resources that may incur charges.

## Application endpoints

The service listens on port `3000` by default.

| Endpoint | Purpose |
| --- | --- |
| `/` | Returns a basic service message and environment. |
| `/health` | Container health check: confirms the application process can serve HTTP requests. |
| `/ready` | ALB target-group health check: controls whether the task receives user traffic. |
| `/api` | Returns service metadata and the current timestamp. |

The ECS container health check and Docker image health check use `/health`, while the Application Load Balancer uses `/ready`. During SIGTERM or SIGINT shutdown, the app changes `/ready` to HTTP 503 before closing its listener so the ALB can stop routing new traffic while in-flight requests drain. Each response includes a server-generated `X-Request-ID`; one structured JSON log is emitted per completed request, with query strings excluded to avoid logging tokens.

## Run locally

Requires Node.js 20+ and npm.

```bash
cd app
npm ci
npm test
npm start
```

Open [http://localhost:3000/health](http://localhost:3000/health) or [http://localhost:3000/ready](http://localhost:3000/ready) to check the service. The tests use Node's built-in test runner and an ephemeral local port; they do not require AWS or Dynatrace credentials.

## Build the container locally

From the repository root:

```bash
docker build -f app/dockerfile -t ecs-dynatrace-app:local app/
docker run --rm -p 3000:3000 ecs-dynatrace-app:local
```

## Repository structure

```text
.
├── app/
│   ├── server.js
│   ├── package.json
│   ├── package-lock.json
│   ├── dockerfile
│   └── .dockerignore
└── terraform/
    ├── main.tf
    ├── providers.tf
    ├── variables.tf
    ├── outputs.tf
    └── .terraform.lock.hcl
```

## Terraform and credentials

Review every variable and resource before applying Terraform. Use the standard AWS credential chain for AWS authentication and provide Dynatrace values through local Terraform variables or a secure CI/CD secret store.

Never commit real tokens, passwords, populated `terraform.tfvars` files, Terraform state, or local environment files. Confirm the AWS account and workspace before applying or destroying infrastructure.

## Teardown

Terraform-managed infrastructure can continue to incur AWS charges. After testing, review the resources and run `terraform destroy` from the Terraform working directory only when you are certain the environment is no longer required.
