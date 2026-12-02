# Family Travel App — Agentic Baby Travel Companion

A mobile-first, full-stack web application helping first-time parents travel calmly with a baby—focusing on verified **Mother Rooms**, **Rest & Snack Stops (high chairs & changing tables)**, and **Stroller-Smooth Baby Sights**.

---

## Architecture Overview

| Pillar | Implementation | Key Files |
| :--- | :--- | :--- |
| **Tool & Interface Design** | 5 custom Gemini `FunctionDeclaration` tools (`search_baby_stops`, `analyze_itinerary_rhythm`, `propose_plan_update`, `audit_packing_readiness`, `remember_family_preference`) with multi-sentence docstrings, explicit JSON Schemas + runtime Zod validation, and structured guided errors (`errorCode`, `recoveryHint`, `validOptions`). | `server/tools/registry.ts`, `server/tools/toolTypes.ts` |
| **Context & Memory** | Persistent SQLite database (`better-sqlite3`, WAL mode), semantic vector memory store (`text-embedding-004` + cosine similarity with deterministic offline fallback), rolling conversation history compaction, and non-blocking async memory extraction. | `server/db/database.ts`, `server/memory/vectorStore.ts`, `server/memory/memoryManager.ts` |
| **Orchestration & Logic** | Multi-agent orchestration (**Intent Router** → **Care & Planner Specialist** / **Live Maps Scout** → **Synthesizer**), dynamic model routing (`fast`: `gemini-2.5-flash-lite`, `balanced`: `gemini-2.5-flash`, `reasoning`: `gemini-2.5-pro`) with automatic fallback, input/output security & pediatric medical-emergency guardrails, and **Human-in-the-Loop (HITL)** approval workflow. | `server/orchestrator/agentOrchestrator.ts`, `server/orchestrator/modelRouter.ts`, `server/guardrails/securityGuardrails.ts` |
| **Observability & Tracing** | OpenTelemetry `NodeSDK` (OTLP HTTP + console exporter) with `gen_ai.*` and tool spans, structured JSON logging correlated with `traceId`/`spanId`, persistent Intent-vs-Outcome telemetry (`/api/observability/summary`), and centralized PII/secret redaction across logs, traces, and outputs. | `server/instrumentation.ts`, `server/observability/logger.ts`, `server/observability/telemetry.ts`, `server/observability/piiRedactor.ts` |
| **Infrastructure & CI/CD** | Backend-only API key isolation (zero secrets or `@google/genai` in client JS bundle), `helmet` + rate limiting, Vitest unit/integration suite, automated Agent Eval suite (`npm run eval`), multi-stage `Dockerfile` + `docker-compose.yml` (with Jaeger UI), Terraform IaC for Cloud Run + Secret Manager, and GitHub Actions CI/CD. | `vite.config.ts`, `Dockerfile`, `docker-compose.yml`, `infra/terraform/`, `.github/workflows/ci.yml`, `tests/`, `evals/` |

---

## Quick Start (Local Development)

```bash
npm install
cp .env.example .env   # Add GEMINI_API_KEY (kept strictly backend-only)
npm run dev            # Runs Express API (:8080) + Vite frontend (:3000) with /api proxy
```

### Tests, Evals & Security Verification

```bash
npm run typecheck                 # Strict TypeScript checks (frontend + backend)
npm test                          # Vitest unit & integration suites
npm run eval                      # Automated Agent Evaluation suite (deterministic CI mode)
npm run build                     # Builds Vite client (dist/) + compiled Node server (dist-server/)
npm run verify:no-client-secrets  # Verifies zero API keys or GenAI SDK leaked into dist/
```

To run the evaluation suite against live Gemini models:
```bash
EVAL_LIVE_LLM=true GEMINI_API_KEY=your_key npm run eval
```

### Run with Docker + Jaeger Trace Viewer

```bash
docker compose up --build
# App:       http://localhost:8080
# Jaeger UI: http://localhost:16686
```

### Deploy with Terraform (Google Cloud Run + Secret Manager)

```bash
cd infra/terraform
terraform init
terraform plan \
  -var="project_id=YOUR_GCP_PROJECT" \
  -var="container_image=us-central1-docker.pkg.dev/YOUR_GCP_PROJECT/apps/family-travel-app:latest"
```
