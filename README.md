# API Catalog Assistant

A Fastify and TypeScript service that answers natural-language questions about an API catalog, evaluates OpenAPI documents against a weighted quality rubric, explains ambiguity instead of guessing, and exposes evidence for every deterministic result.

The implementation uses one constrained OpenAI call only for interpretation. Catalog retrieval, dependency traversal, OpenAPI inspection, scoring, ranking, evidence construction, and answer formatting are deterministic.

## What it supports

- Exact API lookup and normalized catalog filtering
- Direct and transitive dependency and reverse-impact analysis
- Detection of externally exposed APIs without gateways
- Detection of deprecated dependencies used by active APIs
- Deterministic capability candidate matching
- Assessment of ten OpenAPI specifications against twelve rubric rules
- Weighted overall and category scores with concrete remediation
- Deterministic specification ranking
- Explicit clarification for ambiguous, unsupported, or unknown entities
- Narrow fallback interpretation when OpenAI is unavailable
- Reproducible S01–S10 scenario evaluation

## Requirements

- Node.js 22 or newer
- npm
- An OpenAI API key only for model-assisted interpretation or live scenario runs

## Installation

```bash
npm install
cp .env.example .env
```

The application does not load `.env` automatically. Export variables in the shell, use a process manager that supplies them, or start through an environment-loading tool.

Example for a local shell:

```bash
set -a
source .env
set +a
npm run dev
```

The repository expects these assignment files to remain available relative to the process working directory:

```text
data/catalog.json
data/rubric.json
data/specs/
data/scenarios.json
```

Catalog and rubric validation occurs before the server starts listening. The spec directory is discovered at startup, while individual YAML specifications are parsed lazily and cached.

## Environment

| Variable            | Required | Default        | Purpose                                 |
| ------------------- | -------- | -------------- | --------------------------------------- |
| `NODE_ENV`          | No       | `development`  | Runtime mode                            |
| `HOST`              | No       | `0.0.0.0`      | Listen address                          |
| `PORT`              | No       | `3000`         | Listen port                             |
| `LOG_LEVEL`         | No       | `info`         | Fastify/Pino log level                  |
| `OPENAI_API_KEY`    | No       | unset          | Enables the primary model planner       |
| `OPENAI_MODEL`      | No       | `gpt-4.1-mini` | Structured planning model               |
| `OPENAI_TIMEOUT_MS` | No       | `5000`         | Model-planning deadline in milliseconds |

When `OPENAI_API_KEY` is absent, the service remains functional through its deliberately narrow deterministic fallback. The fallback recognizes only high-confidence structural phrases and exact catalog vocabulary; it does not attempt broad natural-language understanding.

## Commands

```bash
npm run dev                 # watch-mode development server
npm run typecheck           # strict TypeScript validation
npm test                    # complete Vitest suite
npm run test:watch          # watch-mode tests
npm run build               # emit production JavaScript into dist/
npm start                   # run the compiled server
npm run scenarios           # readable deterministic S01–S10 run
npm run --silent scenarios:json  # machine-readable scenario JSON
npm run scenarios:live      # optional OpenAI-assisted scenario run
```

Recommended final verification:

```bash
npm run typecheck
npm test
npm run build
npm run scenarios
```

## HTTP API

### Health

```http
GET /health
```

```json
{
  "status": "ok"
}
```

### Assistant query

```http
POST /api/assistant/query
Content-Type: application/json
```

```json
{
  "query": "Which payment APIs are production-ready?"
}
```

Successful responses contain the interpreted plan, deterministic prose, structured evidence, and the planner path:

```json
{
  "outcome": "answer",
  "plan": {
    "kind": "catalog_filter",
    "filters": {
      "domains": ["Payments"],
      "statuses": ["production"]
    }
  },
  "answer": "Found 4 matching APIs: fx-rates-api, ledger-api, payments-api, payouts-api.",
  "evidence": [
    {
      "type": "api",
      "api": {
        "name": "fx-rates-api",
        "domain": "Payments"
      }
    }
  ],
  "planner": {
    "source": "model"
  }
}
```

The exact catalog records in `evidence` contain all validated catalog fields; the example is abbreviated for readability.

An ambiguous request is a normal clarification outcome rather than an error:

```json
{
  "outcome": "clarification",
  "plan": {
    "kind": "clarification",
    "reason": "ambiguous",
    "message": "No exact billing-api exists. Specify the API you want assessed."
  },
  "answer": "No exact billing-api exists. Specify the API you want assessed.",
  "evidence": [],
  "planner": {
    "source": "fallback"
  }
}
```

Invalid route input returns a controlled `400` response:

```json
{
  "error": {
    "code": "INVALID_ASSISTANT_QUERY",
    "message": "Request body must contain a non-empty query string."
  }
}
```

## Architecture

```text
                     ┌─────────────────────────────┐
POST /api/... ──────▶│ Fastify route + validation │
                     └──────────────┬──────────────┘
                                    │
                                    ▼
                     ┌─────────────────────────────┐
                     │      AssistantService       │
                     └──────────────┬──────────────┘
                                    │
                       interpret    │    execute
                                    │
             ┌──────────────────────┴──────────────────────┐
             ▼                                             ▼
┌───────────────────────────┐                ┌──────────────────────────┐
│     ResilientPlanner      │                │ Deterministic services   │
│                           │                │                          │
│ OpenAI structured output  │                │ CatalogService           │
│          or               │                │ SpecAssessmentService    │
│ narrow fallback planner   │                └─────────────┬────────────┘
└─────────────┬─────────────┘                              │
              │                                            ▼
              ▼                               ┌──────────────────────────┐
┌───────────────────────────┐                 │ File-backed repositories │
│ PlanResolver              │                 │ catalog / rubric / specs │
│ catalog-derived entities  │                 └─────────────┬────────────┘
└─────────────┬─────────────┘                              │
              └──────────────────┬─────────────────────────┘
                                 ▼
                    ┌──────────────────────────┐
                    │ evidence + deterministic │
                    │ AnswerPresenter          │
                    └──────────────────────────┘
```

### Core boundaries

- `src/domain/` contains validated domain contracts, graph traversal, OpenAPI inspection, rubric evaluation, scoring, plans, and result DTOs.
- `src/repositories/` owns filesystem discovery, parsing, validation, and successful spec caching.
- `src/orchestration/` owns model/fallback interpretation and post-model entity resolution.
- `src/services/` executes resolved plans through deterministic domain operations.
- `src/presentation/` converts typed results into stable human-readable answers.
- `src/routes/` validates HTTP input and delegates to services.
- `scripts/run-scenarios.ts` evaluates S01–S10 in deterministic fixture mode or optional live-model mode.

## Scenario results

The reviewed deterministic run passes all ten supplied scenarios:

```text
Scenarios: 10
Passed:    10
Failed:    0
```

The current spec ranking is:

1. `payments-api` — 91
2. `inventory-api` — 74
3. `orders-api` — 74
4. `analytics-events-api` — 71
5. `identity-api` — 68
6. `loyalty-rewards-api` — 65
7. `notifications-api` — 65
8. `fraud-detection-api` — 59
9. `customer-api` — 47
10. `shipping-api` — 47

See [`docs/SCENARIO_RESULTS.md`](docs/SCENARIO_RESULTS.md) for observed behavior and self-assessment.

## Design and operational documents

- [`docs/DECISION_LOG.md`](docs/DECISION_LOG.md) — final architectural decisions and alternatives
- [`docs/FAILURE_ANALYSIS.md`](docs/FAILURE_ANALYSIS.md) — known failure modes, limits, and mitigations
- [`docs/SCALING_PLAN.md`](docs/SCALING_PLAN.md) — path from the assignment dataset to thousands of APIs
- [`docs/SCENARIO_RESULTS.md`](docs/SCENARIO_RESULTS.md) — deterministic S01–S10 results
- [`docs/DESIGN_NOTES.md`](docs/DESIGN_NOTES.md) — historical implementation ledger retained for traceability

## Source documentation map

| Concern                                                            | Primary documentation                                              |
| ------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Fastify server, routes, plugins, decorators, and injection testing | [Fastify documentation](https://fastify.dev/docs/latest/)          |
| Runtime schemas and inferred types                                 | [Zod documentation](https://zod.dev/)                              |
| OpenAI Responses API and structured model output                   | [OpenAI API documentation](https://platform.openai.com/docs/)      |
| YAML parsing                                                       | [`yaml` documentation](https://eemeli.org/yaml/)                   |
| Testing and mocks                                                  | [Vitest guide](https://vitest.dev/guide/)                          |
| TypeScript and Node-compatible ESM                                 | [TypeScript documentation](https://www.typescriptlang.org/docs/)   |
| Node filesystem and process lifecycle APIs                         | [Node.js API documentation](https://nodejs.org/api/)               |
| OpenAPI semantics used by the evaluator                            | [OpenAPI Specification](https://spec.openapis.org/oas/latest.html) |

## Intentional limitations

- The model interprets requests but never directly answers from memory.
- The fallback planner is intentionally modest and will ask for clarification often.
- OpenAPI loading validates only the structural subset needed for inspection, not full specification conformance.
- Only local `#/...` references are resolved.
- Rubric findings are deterministic heuristics tied to the supplied twelve rules.
- The service has no authentication, persistence, rate limiting, distributed cache, or multi-tenant isolation because those are outside the assignment scope.

The production-oriented next steps are documented in [`docs/SCALING_PLAN.md`](docs/SCALING_PLAN.md).
