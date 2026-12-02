terraform {
  required_version = ">= 1.6.0"

  required_providers {
    google = {
      source  = "hashicorp/google"
      version = "~> 6.0"
    }
  }
}

provider "google" {
  project = var.project_id
  region  = var.region
}

# Dedicated least-privilege runtime service account
resource "google_service_account" "app_runtime" {
  account_id   = "${var.service_name}-sa"
  display_name = "Family Travel App Cloud Run Runtime SA"
}

# Secret Manager store for GEMINI_API_KEY (never committed or bundled into client JS)
resource "google_secret_manager_secret" "gemini_api_key" {
  secret_id = "${var.service_name}-gemini-api-key"

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_iam_member" "runtime_secret_access" {
  secret_id = google_secret_manager_secret.gemini_api_key.id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.app_runtime.email}"
}

resource "google_project_iam_member" "runtime_trace_writer" {
  project = var.project_id
  role    = "roles/cloudtrace.agent"
  member  = "serviceAccount:${google_service_account.app_runtime.email}"
}

resource "google_cloud_run_v2_service" "family_travel_app" {
  name     = var.service_name
  location = var.region
  ingress  = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.app_runtime.email

    scaling {
      min_instance_count = var.min_instances
      max_instance_count = var.max_instances
    }

    containers {
      image = var.container_image

      ports {
        container_port = 8080
      }

      env {
        name  = "NODE_ENV"
        value = "production"
      }

      env {
        name  = "OTEL_SERVICE_NAME"
        value = var.service_name
      }

      env {
        name  = "DATABASE_PATH"
        value = "/tmp/family_travel.db"
      }

      env {
        name = "GEMINI_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.gemini_api_key.secret_id
            version = "latest"
          }
        }
      }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }

      liveness_probe {
        http_get {
          path = "/api/health"
        }
      }
    }
  }

  depends_on = [
    google_secret_manager_secret_iam_member.runtime_secret_access,
    google_project_iam_member.runtime_trace_writer,
  ]
}
