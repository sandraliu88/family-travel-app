output "service_url" {
  description = "HTTPS URL of the deployed Family Travel App Cloud Run service."
  value       = google_cloud_run_v2_service.family_travel_app.uri
}

output "runtime_service_account" {
  description = "Least-privilege service account email assigned to Cloud Run."
  value       = google_service_account.app_runtime.email
}

output "gemini_secret_id" {
  description = "Secret Manager ID where GEMINI_API_KEY versions must be uploaded."
  value       = google_secret_manager_secret.gemini_api_key.secret_id
}
