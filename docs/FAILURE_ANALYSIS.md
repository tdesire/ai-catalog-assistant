# Failure Analysis

This document describes where the current system can fail, how failures appear, and what should change before broader production use.

## Failure-handling principles

1. Do not allow model output to bypass deterministic validation.
2. Do not convert expected ambiguity or absent optional data into internal errors.
3. Fail startup when required catalog or rubric data is invalid.
4. Keep unknown internal failures generic at the HTTP boundary and log the actual error server-side.
5. Preserve enough structured evidence to reproduce and investigate decisions.

## Current failure modes

### 1. OpenAI is absent, slow, unavailable, or returns invalid structure

**Current behavior**

- No API key: the fallback planner is used directly.
- Timeout, client failure, or invalid model output: `ResilientPlanner` invokes the fallback.
- Response metadata reports `planner.source = "fallback"`.

**Residual risk**

The fallback intentionally understands very little, so valid natural-language requests may become clarification outcomes.

**Mitigation**

This is a precision-first degradation mode. Production systems should additionally track fallback rate, timeout rate, schema-validation failures, model/version, and request latency.

---

### 2. The model returns a valid-shaped but fabricated entity

**Current behavior**

`PlanResolver` validates names and filters against catalog- and spec-derived vocabulary. Unknown values produce an explicit clarification.

**Residual risk**

The model may select the wrong existing entity, especially when several catalog entries are semantically similar. Shape and existence validation cannot prove intent.

**Mitigation**

For higher-stakes use, add confidence metadata, candidate alternatives, and confirmation when multiple close matches exist. Do not silently introduce fuzzy auto-selection.

---

### 3. Required catalog or rubric files are missing or invalid

**Current behavior**

Application construction fails before the server listens. Filesystem, JSON parsing, and Zod validation failures are wrapped with file context.

**Residual risk**

A deployment can remain unavailable until the data is corrected. Error logs may be the only diagnostic channel.

**Mitigation**

At scale, validate and version datasets in CI before deployment, publish immutable artifacts, and expose deployment/readiness diagnostics separately from public errors.

---

### 4. The spec directory is missing

**Current behavior**

Repository creation fails during startup because directory discovery is required.

**Residual risk**

Catalog-only functionality cannot start even though it does not require spec contents.

**Reason for current choice**

The assignment defines the spec directory as a required application resource and ranking depends on its inventory.

**Mitigation**

If catalog-only availability becomes a product requirement, split readiness by capability and make the assessment subsystem independently degradable.

---

### 5. An individual spec is missing

**Current behavior**

Assessment returns an explicit unavailable/missing domain outcome. The request succeeds without a fabricated score.

**Residual risk**

A catalog entry and spec filename can drift without startup detection.

**Mitigation**

Add an ingestion audit reporting catalog APIs with missing specs and specs without catalog records. Keep absence separate from quality score.

---

### 6. An individual spec contains malformed YAML or fails the minimum shape check

**Current behavior**

The repository throws a controlled `SpecParseError`; the assessment service returns an unavailable/malformed outcome. Successful parses alone are cached.

**Residual risk**

Repeated requests for the same malformed spec repeat filesystem and parser work.

**Mitigation**

Cache negative results with source version metadata, or validate specs during ingestion and store parse status.

---

### 7. A spec uses external or non-local references

**Current behavior**

The inspector resolves local `#/...` JSON Pointer references only. External file and URL references remain unresolved.

**Impact**

Rules that depend on referenced parameters, schemas, responses, or examples can report false findings.

**Mitigation**

Introduce a bounded reference loader with an allowlist, cycle detection, byte/depth limits, and explicit network policy. Prefer resolving at ingestion rather than during user requests.

---

### 8. A spec is valid OpenAPI but uses structures outside the evaluator’s heuristic coverage

**Current behavior**

The shallow schema accepts inspectable documents, but twelve custom evaluators implement the supplied rubric rather than full OpenAPI semantics.

**Impact**

Complex composition, callbacks, webhooks, discriminator behavior, multiple media types, links, advanced security combinations, or vendor extensions may be under-counted or misclassified.

**Mitigation**

Add fixture-driven regression cases for newly supported constructs. If formal conformance is required, run a dedicated standards validator alongside—not instead of—the quality rubric.

---

### 9. Local reference cycles or unusually deep structures

**Current behavior**

Local pointer lookup is bounded by the operations performed by evaluators, but arbitrary recursive schema walking can still encounter deeply nested or cyclic object structures after parsing.

**Impact**

Pathological documents could cause high CPU use, stack pressure, or excessive findings.

**Mitigation**

Add traversal depth, node-count, and finding-count limits; use iterative walking where necessary; reject oversized documents before parsing.

---

### 10. Catalog dependency cycles

**Current behavior**

Graph traversal uses visited sets, so cycles terminate. Results are ordered by depth and name.

**Residual risk**

A cycle is tolerated but not reported as a catalog-quality problem.

**Mitigation**

Add an ingestion audit for strongly connected components if dependency-cycle governance becomes important.

---

### 11. Unknown dependency names in catalog records

**Current behavior**

Traversal indexes known catalog APIs. References to nonexistent APIs cannot yield full records and may be absent from user-facing graph results.

**Impact**

Catalog integrity defects can be hidden.

**Mitigation**

Validate dependency referential integrity during ingestion and report dangling edges separately. Do not fail all startup unless governance requires strict consistency.

---

### 12. Capability matching over-returns candidates

**Current behavior**

Matching uses deterministic exact terms over catalog metadata and returns candidate APIs with matched terms. It does not claim to construct a complete integration architecture.

**Impact**

An API sharing one capability can appear even when it is not necessary for the user’s feature.

**Mitigation**

Keep the result labeled as candidates. Future ranking can incorporate matched-term coverage, dependency relationships, lifecycle status, and caller-provided constraints while preserving evidence.

---

### 13. Ambiguous natural-language wording

**Current behavior**

The system asks for clarification rather than guessing when the resolver cannot identify one valid entity. S09 and S10 exercise this behavior.

**Residual risk**

A model may still produce a confident but unintended valid plan.

**Mitigation**

Return the resolved plan to clients, preserve evidence, and introduce confirmation for destructive or high-impact workflows. This service is read-only, limiting harm.

---

### 14. Score policy is subjective

**Current behavior**

Severity maps to low `1`, medium `3`, high `5`; a rule passes or loses its full weight. Ties break alphabetically.

**Impact**

Different stakeholders may expect different severity values, partial credit, or per-finding penalties. Rankings are policy outcomes, not objective truth.

**Mitigation**

Version the scoring policy, return rule-level evidence, and make weights configurable through validated rubric data when requirements stabilize.

---

### 15. Answer prose is intentionally bounded

**Current behavior**

Assessment answers include representative findings and fixes, with counts for omitted repeated findings. Full details remain in evidence.

**Impact**

A text-only consumer may not see every issue.

**Mitigation**

Clients needing completeness should render the evidence DTO. A future query option could request concise versus exhaustive presentation without changing assessment logic.

---

### 16. Large or hostile HTTP requests

**Current behavior**

The route requires a strict body with a non-empty query string no longer than 4,000 characters. Fastify supplies its normal request parsing behavior.

**Residual risk**

There is no authentication, tenant isolation, per-user quota, rate limiting, or explicit request-body limit configured for production abuse scenarios.

**Mitigation**

Add authentication, authorization, rate limiting, body-size limits, concurrency controls, audit logging, and upstream timeout budgets before exposing the service publicly.

---

### 17. Sensitive data in logs or model prompts

**Current behavior**

Planner context contains catalog vocabulary and user text. The supplied dataset is synthetic. Unknown errors are logged by the server.

**Residual risk**

Real catalogs or user requests may contain confidential names or operational details that should not be sent to an external model or written to logs.

**Mitigation**

Classify fields, redact prompts and logs, support a no-model policy, document retention, use approved regional endpoints, and add tenant-specific access controls.

---

### 18. In-memory cache staleness

**Current behavior**

Successfully parsed specs are cached for the life of the process. Catalog and rubric are loaded once.

**Impact**

Editing files while the server runs does not refresh existing data reliably.

**Mitigation**

Treat inputs as immutable deployment artifacts, or add versioned reloads with atomic repository swaps and cache invalidation.

---

### 19. Process-local scaling limits

**Current behavior**

Repositories, graph indexes, planner context, and spec cache live in one Node process.

**Impact**

Every replica repeats loading and caching. Large datasets increase memory, startup time, and ranking latency.

**Mitigation**

Follow the phased plan in `SCALING_PLAN.md`: ingestion validation, persistent indexes, precomputed assessments, versioned caches, and asynchronous recomputation.

## Defects discovered during scenario hardening

### Assessment answers initially lacked actionable findings

S06 and S07 revealed that returning only a score and failed-rule count did not satisfy requests for concrete problems and fixes.

**Correction**

`AnswerPresenter` now includes failed rule IDs, representative findings, and representative remediation while preserving complete evidence arrays.

**Regression protection**

Presenter tests assert the actionable details.

### The first S05 assertion expected the wrong API

The initial scenario self-assessment expected `notifications-api`, while the exact SMS capability in the catalog belongs to `sms-api`.

**Correction**

The fixture assertion was updated. Production matching behavior was already correct.

## What the system deliberately does not promise

- Full semantic understanding of arbitrary natural language
- Full OpenAPI standards validation
- Complete resolution of remote references
- Security vulnerability detection beyond the supplied rubric
- Production-grade authentication or abuse resistance
- Objective universal quality scores
- Automatic generation of integration code
- Real-time awareness of file changes

These are scope boundaries, not hidden capabilities.
