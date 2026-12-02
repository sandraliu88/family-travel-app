variable "project_id" {
  description = "Google Cloud project ID for deploying Family Travel App."
  type        = string
}

variable "region" {
  description = "Google Cloud region for Cloud Run and Secret Manager."
  type        = string
  default     = "us-central1"
}

variable "service_name" {
  description = "Cloud Run service name."
  type        = string
  default     = "family-travel-app"
}

variable "container_image" {
  description = "Container image URI in Artifact Registry (e.g., us-central1-docker.pkg.dev/PROJECT/repo/family-travel-app:latest)."
  type        = string
}

variable "min_instances" {
  description = "Minimum warm Cloud Run instances."
  type        = number
  default     = 0
}

variable "max_instances" {
  description = "Maximum auto-scaled Cloud Run instances."
  type        = number
  default     = 4
}
