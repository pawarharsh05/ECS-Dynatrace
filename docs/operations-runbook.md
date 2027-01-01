# ECS + Dynatrace Operations Runbook

This runbook covers the demo service deployed to Amazon ECS on AWS Fargate. Terraform creates billable resources, including an Application Load Balancer, NAT-free public networking, Fargate tasks, ECR, and CloudWatch Logs. Confirm the AWS account and region before every change.

## Pre-deployment checks

1. Confirm the active AWS identity with `aws sts get-caller-identity`.
2. Confirm the intended region and Terraform workspace.
3. Review `terraform plan`; verify that it will not replace or destroy resources unexpectedly.
4. Confirm the Dynatrace secret values are supplied through a secure local variable file or secret manager. Never commit tokens or populated `terraform.tfvars`.
5. Build and push the application image to the ECR repository created by Terraform.

## Application and ALB health

The application exposes:

- `GET /` — basic service status and runtime environment.
- `GET /health` — liveness endpoint used by the Docker and ECS container health checks.
- `GET /ready` — ALB readiness endpoint; returns HTTP 503 after the app begins shutdown.
- `GET /api` — service metadata and an ISO-8601 timestamp.

Check the target group and service after deployment:

```bash
aws ecs describe-services --cluster <cluster-name> --services <service-name>
aws ecs list-tasks --cluster <cluster-name> --service-name <service-name>
aws elbv2 describe-target-health --target-group-arn <target-group-arn>
```

The Docker and ECS container health checks call `/health`. The ALB target group independently checks `/ready`. A healthy ECS task does not by itself guarantee that the ALB target is healthy; inspect both states. During SIGTERM or SIGINT, the app marks itself unready before closing its listener so the ALB can remove the target from traffic while existing requests finish.


## Request correlation and graceful shutdown

Every response includes a server-generated `X-Request-ID`. The application emits a JSON access-log record when the response finishes, with the request ID, method, path, status code, and duration in milliseconds. Query strings are deliberately omitted because they can carry access tokens or other sensitive values. Use the response header to locate the matching record in the ECS CloudWatch log stream.

The ECS task definition sets a 60-second container stop timeout. When ECS sends SIGTERM, the application first changes `/ready` to HTTP 503 and then closes the HTTP listener. The ALB target group can therefore stop routing new requests while the server finishes in-flight connections, subject to the configured task stop timeout. The ECS deployment circuit breaker is enabled with rollback so a deployment that cannot reach steady state is automatically rolled back.

## Common failure checks

### ECS task stops during startup

- Run `aws ecs describe-tasks` for the stopped task and inspect `stoppedReason` and container `reason`.
- Check that the ECR image exists and the execution role can pull it.
- Confirm that the task has access to the Dynatrace secret in Secrets Manager.
- Review the `initoneagent` container exit code; the application container waits for that init container to succeed.

### ALB target is unhealthy

- Confirm the service security group permits traffic from the ALB security group on TCP/3000.
- Confirm the target group uses IP targets and the correct VPC.
- Check application logs and verify `GET /health` returns HTTP 200.
- Check that the ECS task is running and that the listener forwards to the expected target group.

### Dynatrace OneAgent is not loaded

- Inspect the init container logs and exit status.
- Verify the OneAgent image can be pulled.
- Verify the secret JSON fields and the Secrets Manager permissions on the ECS execution role.
- Do not print token values in terminal output, tickets, or CloudWatch logs.

## Logs and release verification

The application and init container write to the CloudWatch log group configured in Terraform. Use the stream prefix to distinguish application logs from init-container logs. Record the image tag and task-definition revision used for each test deployment.

## Rollback

1. Identify the previous known-good task-definition revision.
2. Update the ECS service to use that revision.
3. Wait for the service to stabilize and confirm the ALB target is healthy.
4. Verify `GET /health` and review logs before considering the incident resolved.

Do not delete an ECR image that is still used by a running task definition.

## Teardown and cost control

Before running `terraform destroy`, inspect the complete plan and confirm the workspace and AWS account. Destroying this stack removes the ECS service, cluster, load balancer, ECR repository, networking, log group, and Secrets Manager resources managed by the configuration. Export any logs or artifacts you need first. Verify in the AWS Console that no billable resources remain after teardown.
