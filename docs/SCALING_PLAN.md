# Scaling Plan

The current implementation is optimized for the supplied dataset: sixty APIs, ten specifications, one rubric, and read-only requests. This plan describes how to grow to thousands of APIs and hundreds or thousands of specs without discarding the deterministic architecture.

## Current operating model

```text
immutable files
  ├── eager catalog and rubric validation
  ├── in-memory catalog indexes and dependency graph
  ├── startup spec filename discovery
  ├── lazy YAML parsing and process-local cache
  ├── request-time rubric evaluation
  └── optional one-call model interpretation
```

For the assignment scale this is simple, transparent, and fast enough. Scaling should be driven by measured bottlenecks rather than replacing every component at once.

## Scaling goals

A production evolution should preserve these invariants:

- Model output remains an interpretation proposal, never an authority.
- Every entity is validated against current tenant-scoped data.
- Retrieval, scoring, and ranking remain deterministic and reproducible.
- Answers retain structured evidence and data-version metadata.
- Missing and malformed inputs remain explicit states.
- Scoring policy and assessment versions are auditable.

## Phase 1 — Harden single-process operation

Target: hundreds of APIs and specs with modest traffic.

### Data ingestion

- Add a validation command that checks catalog, rubric, scenario, and spec integrity before deployment.
- Report duplicate names, dangling dependencies, spec/catalog mismatches, parse failures, unsupported external references, and dependency cycles.
- Generate a manifest containing content hashes, modification versions, and discovered spec names.
- Reject oversized files and enforce traversal limits.

### Runtime

- Keep eager catalog/rubric loading.
- Retain in-memory lookup and graph indexes.
- Add bounded least-recently-used spec caching rather than an unbounded map.
- Cache malformed/missing outcomes for a short period.
- Add request, planning, parsing, evaluation, and presentation latency metrics.

### API hardening

- Add authentication, authorization, rate limiting, body-size limits, correlation IDs, and request time budgets.
- Add readiness diagnostics distinct from liveness.
- Include dataset version, rubric version, evaluator version, and model version in response metadata.

### Testing

- Expand synthetic fixtures for OpenAPI composition and reference edge cases.
- Add property-based tests for graph cycles, ordering, and filter normalization.
- Run deterministic scenarios in CI on every change.

## Phase 2 — Separate ingestion from serving

Target: thousands of APIs and hundreds to low thousands of specs.

### Persistent data model

Move validated source data into a relational store such as PostgreSQL:

```text
api
api_tag
api_dependency
spec
spec_version
rubric
rubric_rule
assessment
assessment_rule_result
assessment_finding
```

Store raw source artifacts in object storage and immutable versions in the database.

### Why relational first

- Exact catalog filters map naturally to indexed columns and join tables.
- Dependency edges can be queried recursively with common table expressions.
- Assessment versions and findings require transactional, auditable records.
- The workload does not initially require a graph database.

Suggested indexes:

- normalized API name, domain, status, protocol, gateway, owner
- tag value and API/tag join
- dependency source and target
- spec API ID and content hash
- assessment spec version, rubric version, evaluator version, score

### Ingestion pipeline

```text
source change
   ↓
validate and normalize
   ↓
persist immutable source version
   ↓
parse and inspect spec
   ↓
compute assessment
   ↓
publish versioned indexes/cache entries
```

Use a queue only when ingestion and assessment work can no longer complete within deployment or request budgets.

### Serving path

- Read catalog metadata and precomputed assessments from the database.
- Keep deterministic service interfaces so file repositories can be replaced with database implementations.
- Cache hot exact lookups, vocabulary snapshots, rankings, and assessments in a shared cache.
- Invalidate by content/version key rather than broad time-based eviction.

## Phase 3 — Precompute graph and assessment products

Target: larger catalogs, frequent ranking, and heavier concurrency.

### Dependency analysis

Options in increasing complexity:

1. Recursive SQL for ad hoc direct/transitive queries.
2. Materialized transitive-closure table refreshed after dependency changes.
3. Dedicated graph system only if path queries, temporal graph history, or highly connected traversal dominate workload.

For most API catalogs, a relational edge table plus recursive SQL is sufficient.

### Assessment computation

- Compute assessments when a spec, rubric, or evaluator version changes.
- Store rule-level results and findings, not only the aggregate score.
- Precompute category scores and global ranking snapshots.
- Make ranking a database query over the current assessment version.
- Reassess incrementally by content hash.

### Cache keys

Use explicit version components:

```text
assessment:{tenant}:{spec_hash}:{rubric_version}:{evaluator_version}
ranking:{tenant}:{catalog_version}:{rubric_version}:{evaluator_version}
vocabulary:{tenant}:{catalog_version}
```

This prevents stale results from silently crossing policy or data updates.

## Phase 4 — Multi-tenant and high-availability operation

### Isolation

- Scope every catalog, spec, rubric, cache key, and planner context by tenant.
- Enforce authorization at repository/service boundaries, not only routes.
- Encrypt source artifacts and credentials.
- Support tenant-specific model policies, including model-disabled operation.

### Availability

- Run stateless API replicas behind a load balancer.
- Move durable state to managed database/object storage.
- Use shared caching where beneficial.
- Add circuit breakers and budgets around model calls.
- Keep deterministic execution available when the model provider is degraded.

### Observability

Track:

- request outcomes by plan kind
- clarification and unknown-entity rates
- model versus fallback usage
- model latency, timeout, invalid-output, and failure rates
- repository and cache latency
- assessment and ranking duration
- findings by rule and severity
- data-version distribution across replicas
- scenario-regression status

Do not log raw prompts or catalog values by default in sensitive environments.

## Planner scaling

The planner prompt currently includes catalog-derived vocabulary. At thousands of APIs, sending every API name and value on each request becomes expensive.

### Near-term

- Cache the serialized vocabulary by catalog version.
- Send compact unique values and exact API names only when prompt size remains acceptable.
- Record prompt token counts and model latency.

### Larger catalogs

Use deterministic candidate retrieval before the model:

1. Token and exact-value matching over normalized vocabulary.
2. Optional lexical search to select a bounded candidate set.
3. Supply only those candidates to the model.
4. Validate the returned entity against the full repository.

Semantic retrieval can be added for candidate generation, but it must not directly execute a plan or bypass exact resolution. A vector store is optional, not foundational.

### Model reliability

- Pin and record model versions where supported.
- Maintain an interpretation evaluation set separate from deterministic scenario fixtures.
- Compare model upgrades before rollout.
- Set per-request deadlines and retry only safe transient failures.
- Keep one-call planning unless evidence shows a multi-step interaction is necessary.

## OpenAPI scaling

### Parsing and reference resolution

- Parse during ingestion rather than user requests.
- Store a normalized intermediate representation used by evaluators.
- Resolve local and approved external references with cycle, size, scheme, and host restrictions.
- Deduplicate identical documents by content hash.

### Evaluator evolution

- Version each evaluator release.
- Keep rule implementations pure where possible.
- Run rules independently to support incremental development and parallel execution.
- Add a formal conformance validator as a separate signal.
- Preserve raw findings so scoring policies can change without reparsing when feasible.

### Finding volume

For very large specs:

- cap findings returned per rule in synchronous responses
- retain full findings in persistent storage
- paginate evidence
- include counts and stable finding identifiers

## Performance expectations and budgets

Establish budgets only after measurement. A reasonable initial target split is:

```text
HTTP validation and dispatch       < 10 ms
catalog lookup/filter/graph        < 50 ms p95
cached assessment/ranking          < 100 ms p95
uncached local spec assessment     < 500 ms p95
model interpretation               separately budgeted and timed out
```

The model call will usually dominate end-to-end latency; deterministic fallback should remain available.

## Security and governance

Before real organizational data is used:

- classify catalog and spec sensitivity
- redact secrets and personal data before storage or model submission
- restrict external reference fetching
- scan uploaded YAML and JSON sizes and content types
- maintain audit logs for source and rubric changes
- require reviewer approval for scoring-policy changes
- separate public answer text from privileged evidence fields where necessary
- define data retention and model-provider policies

## Migration sequence

1. Add manifests, integrity audits, metrics, and bounded caches to the current service.
2. Introduce repository contract tests so file and database implementations behave identically.
3. Build an ingestion command that writes normalized data and assessments to PostgreSQL.
4. Add database repositories behind existing interfaces.
5. Move assessment from request time to content-version-triggered jobs.
6. Add shared versioned caches and stateless replicas.
7. Introduce tenant isolation and authorization.
8. Consider specialized search or graph infrastructure only from observed query patterns.

This sequence preserves the tested domain and orchestration layers while replacing infrastructure incrementally.
