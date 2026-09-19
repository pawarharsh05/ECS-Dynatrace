variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Project name"
  type        = string
  default     = "ecs-dynatrace"
}

variable "vpc_cidr" {
  description = "VPC CIDR"
  type        = string
  default     = "10.0.0.0/16"
}

variable "dynatrace_api_url" {
  type      = string
  sensitive = true
}

variable "dynatrace_paas_token" {
  type      = string
  sensitive = true
}

variable "dynatrace_tenant_token" {
  type      = string
  sensitive = true
}

variable "dynatrace_connection_point" {
  type      = string
  sensitive = true
}