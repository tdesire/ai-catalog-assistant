# Design Notes

> **Historical implementation ledger:** This file is retained for traceability and records decisions as they evolved during Stages 1–8. For the final consolidated rationale, see [`DECISION_LOG.md`](DECISION_LOG.md). Known limitations and growth plans are consolidated in [`FAILURE_ANALYSIS.md`](FAILURE_ANALYSIS.md) and [`SCALING_PLAN.md`](SCALING_PLAN.md).

This file is a working implementation ledger. Entries are provisional until the final decision log is written from the completed implementation and scenario results.

## Stage 1 — Core application scaffold

### Separate application construction from process startup

**Context**

The starter placed Fastify construction, route registration, environment access, and `listen()` in `src/server.ts`. Importing that file therefore started a network listener, making isolated route tests and future dependency injection awkward.

**Current choice**

- `src/app.ts` exports `buildApp()` and registers application-wide behavior without listening on a port.
- `src/server.ts` owns process environment parsing, network startup, signal handling, and startup failure logging.

**Alternatives considered**

- Keep a single `server.ts` and test through a real network port.
- Add a dependency-injection framework.

**Tradeoff**

The split adds one file and a small construction boundary, but enables Fastify injection tests and later repository/service wiring without a framework.

**Revisit when**

Only if application construction gains enough optional dependencies to justify a dedicated composition module. A dependency-injection framework is not justified for the current scope.

---

### Validate environment configuration once at startup

**Context**

Reading `process.env` throughout the application spreads coercion, defaults, and validation across unrelated modules. Environment values also arrive as strings and can contain invalid ports or log levels.

**Current choice**

`src/config/env.ts` defines one Zod schema and exposes `parseEnvironment()`. The process entry point parses configuration before starting the server.

Defaults are provided for local development:

- `NODE_ENV=development`
- `HOST=0.0.0.0`
- `PORT=3000`
- `LOG_LEVEL=info`

**Alternatives considered**

- Read and coerce each variable directly in `server.ts`.
- Introduce a larger configuration library.
- Load `.env` files automatically in application code.

**Tradeoff**

Zod adds one runtime dependency, but it will also be used in later stages for catalog, rubric, and model-output validation. The application does not load `.env` files itself; local tooling or the deployment environment should populate `process.env`.

**Revisit when**

Add new variables only when their corresponding feature is implemented. In particular, OpenAI configuration is intentionally deferred until the planner stage.

---

### Use one simple health endpoint

**Context**

Operators, smoke tests, and deployment platforms need a cheap way to verify that the process is responding.

**Current choice**

`GET /health` returns only:

```json
{ "status": "ok" }
```

The route includes a response schema and does not inspect files, repositories, or external services.

**Alternatives considered**

- Separate liveness and readiness endpoints.
- Include timestamps, version metadata, dependency checks, or OpenAI connectivity.

**Tradeoff**

The endpoint proves only that Fastify can handle a request. That is sufficient for this file-backed one-day project and keeps the check stable and inexpensive. Startup validation in later stages will prevent the application from listening when required catalog or rubric data is invalid.

**Revisit when**

Add readiness semantics only if the application gains runtime dependencies that can become unavailable after startup.

### Centralize HTTP error translation without hiding domain outcomes

**Context**

Later stages will need predictable HTTP responses while avoiding disclosure of stack traces or internal error messages.

**Current choice**

ApplicationError carries an explicit status code, stable error code, safe message, and optional safe details.
The Fastify error handler translates ApplicationError instances into public responses.
Unknown errors are logged and returned as a generic 500 INTERNAL_SERVER_ERROR response.

**Alternatives considered**

Return Fastify's default error payloads.
Catch errors in every route.
Create a hierarchy of specialized error subclasses now.

**Tradeoff**

A single error type keeps the current design small. Expected outcomes such as empty search results, ambiguity, or a missing optional spec should remain normal service results rather than exceptions.

**Revisit when**

Add specialized error classes only if distinct handling behavior appears repeatedly. Fastify validation errors may receive a dedicated public mapping when request schemas are added in the assistant-route stage.

### Compile with Node-compatible ESM settings

**Context**

The project declares `"type": "module"` and runs on Node.js. The starter used module: ESNext, moduleResolution: Bundler, and noEmit, which worked with tsx but did not produce a deployable build.

**Current choice**

Type-check with NodeNext module semantics.
Use explicit .js extensions in relative TypeScript imports so emitted ESM runs directly in Node.
Keep tsconfig.json as the shared strict type-check configuration.
Add tsconfig.build.json to emit only src/ into dist/.

**Alternatives considered**

Continue running TypeScript directly in production with tsx.
Use a bundler such as esbuild.
Emit tests alongside production code.

**Tradeoff**

A second TypeScript configuration adds a small amount of configuration, but keeps test files out of dist/ and avoids introducing a build tool for a small backend.

**Revisit when**

A bundler is unnecessary unless deployment constraints or startup performance later require one.

### Use Vitest without a configuration file

**Context**

Stage 1 requires route, environment, and error-handler tests. The project does not need browser behavior, custom transforms, aliases, setup files, or coverage thresholds yet.

**Current choice**

Use Vitest's defaults and keep tests under test/\*_/_.test.ts. Fastify routes are tested using app.inject() without opening a network port.

**Alternatives considered**

Node's built-in test runner.
Add vitest.config.ts immediately.
Start the server on an ephemeral port in tests.

**Tradeoff**

Vitest is an additional development dependency but aligns with the assignment plan and provides mocking support needed for the later OpenAI planner. Omitting configuration reduces surface area until configuration is actually needed.

**Revisit when**

Add vitest.config.ts only when coverage, setup files, aliases, or integration-test separation requires it.

### Graceful shutdown is process-level behavior

**Context**

Container platforms and local terminals terminate services with SIGTERM or SIGINT. Fastify should stop accepting requests and run its close lifecycle before the process exits.

**Current choice**

`src/server.ts` registers one-time handlers for SIGINT and SIGTERM, guards against duplicate shutdown, and calls `app.close()`.

**Alternatives considered**

Let the process terminate immediately.
Move signal listeners into buildApp().
Force an immediate process.exit() after close.

**Tradeoff**

Signal handling remains outside the reusable application factory, so importing and testing buildApp() has no global process side effects. Setting process.exitCode allows Node to finish naturally after Fastify closes.

**Revisit when**

A forced shutdown timeout may be warranted if later resources can hang during close; it is unnecessary for the current scaffold.

## Stage 2 — Domain schemas and file-backed repositories

### Validate required data at the repository boundary

**Context**

`catalog.json` and `rubric.json` are external inputs even though they live in the repository. Treating imported JSON as trusted TypeScript data would allow malformed records to fail later inside unrelated business logic.

**Current choice**

- `src/domain/catalog.ts` and `src/domain/rubric.ts` define Zod schemas and inferred domain types.
- File repositories parse and validate their complete required datasets during asynchronous `create()` calls.
- Invalid or missing required JSON is wrapped in `DataFileError` with the original error retained as its cause.

**Alternatives considered**

- Import JSON directly through TypeScript.
- Validate individual fields only when queried.
- Hand-write TypeScript type guards.

**Tradeoff**

Startup performs a small amount of file I/O and validation, but every later service receives trusted domain data. Zod is already a project dependency and will also validate future planner output.

**Revisit when**

If the catalog becomes too large to load in memory, move validation to ingestion and expose a persistent indexed store. That is not warranted for 60 records.

---

### Use small repository interfaces without a generic repository base class

**Context**

The catalog, rubric, and OpenAPI specs are all file-backed, but they have different loading behavior and domain operations.

**Current choice**

- Define `CatalogRepository`, `RubricRepository`, and `SpecRepository` interfaces around domain-specific operations.
- Implement each with one file-backed class.
- Share only the repeated JSON read/parse/validate operation through `readValidatedJson()`.
- Do not introduce `JsonRepository<T>`, inheritance, or a repository factory.

**Alternatives considered**

- A generic JSON repository base class.
- Services reading files directly.
- Concrete classes without interfaces.

**Tradeoff**

The interfaces add a small amount of code, but they provide useful test seams for later services and planner orchestration. A generic base class would obscure the intentionally different semantics of catalog, rubric, and spec storage.

**Revisit when**

Add infrastructure abstractions only when multiple implementations or repeated lifecycle behavior actually appears.

---

### Eagerly load catalog and rubric; lazily parse specs

**Context**

The catalog and rubric are small required datasets used broadly. OpenAPI files are larger, individually optional, and only needed for assessment requests.

**Current choice**

- Load and validate the catalog and rubric before `buildApp()` resolves.
- Verify and index the specs directory before startup.
- Parse a spec only when `loadSpec()` is called.
- Cache successfully parsed specs in memory.
- Return `undefined` when no spec exists for a requested API.
- Throw `SpecParseError` when an indexed spec exists but cannot be parsed or does not have the minimum OpenAPI shape.

**Alternatives considered**

- Parse all specs during startup.
- Read and parse every spec on every request.
- Treat a missing individual spec as an application startup failure.

**Tradeoff**

Lazy loading keeps startup work bounded and models the expected scaling path to hundreds of specs. A malformed individual spec affects its assessment request rather than preventing catalog-only features from starting.

**Revisit when**

Assessment caching or background pre-validation may be worthwhile if repeated assessment latency becomes measurable.

---

### Keep OpenAPI validation intentionally shallow

**Context**

The supplied specs intentionally contain quality defects. A complete OpenAPI schema validator could reject documents before the quality evaluator has a chance to report those defects.

**Current choice**

`OpenApiDocumentSchema` validates only the minimum structural contract needed by later evaluators:

- an `openapi` version string
- an `info` object
- a `paths` object
- optional `servers`, `security`, and `components`

Unknown fields and intentionally incomplete nested structures are retained.

**Alternatives considered**

- Model the full OpenAPI 3.0.3 specification in Zod.
- Add a full OpenAPI validation library now.
- Accept any YAML value without checking its shape.

**Tradeoff**

Shallow validation does not prove OpenAPI conformance. It does ensure the evaluator receives an object it can inspect while preserving low-quality documents as assessment inputs.

**Revisit when**

A formal conformance result becomes a separate product requirement. It should remain distinct from rubric scoring.

---

### Make application construction asynchronous

**Context**

Required data must be validated before the service starts listening. Node's promise-based file APIs keep startup I/O non-blocking and make failures explicit.

**Current choice**

- `buildApp()` is asynchronous and resolves only after all repositories are initialized.
- `src/server.ts` awaits `buildApp()` before calling `listen()`.
- Tests await application construction before using Fastify injection.
- Repository objects are attached to the Fastify instance through a typed `repositories` decorator as the current composition boundary.

**Alternatives considered**

- Synchronous filesystem reads inside `buildApp()`.
- Construct repositories in `server.ts` and pass them to a synchronous application factory.
- Start listening first and initialize data afterward.

**Tradeoff**

Existing callers must now await `buildApp()`. In return, an application instance cannot exist in a partially initialized state, and startup fails before opening a port when required data is invalid.

**Revisit when**

As more services are introduced, repository construction may move into a dedicated composition module. A dependency-injection framework remains unnecessary.

---

### Normalize only planner vocabulary, not source records

**Context**

The catalog contains inconsistent source casing, including both `production` and `Production`. Later planning needs compact canonical vocabulary, while assessment and evidence may need the original source values.

**Current choice**

- Preserve validated catalog records as supplied.
- Perform case-insensitive API lookup.
- Normalize status vocabulary to lowercase.
- Deduplicate and sort vocabulary values deterministically.
- Preserve conventional casing for domains and protocols.

**Alternatives considered**

- Mutate every catalog record into a normalized form during parsing.
- Expose every raw duplicate value to the planner.
- Defer all normalization to individual services.

**Tradeoff**

Source fidelity and planner clarity are both retained, but later query services must explicitly define comparison normalization. Stage 3 will centralize that behavior.

**Revisit when**

If more inconsistent fields appear, introduce a distinct normalized catalog view rather than silently transforming the source domain objects.

## Stage 3 — Deterministic catalog retrieval

### Keep graph traversal independent from catalog query policy

**Context**

Dependency traversal is a graph concern, while questions such as whether a deprecated dependency is used by an active API are catalog policy. Combining both in one service would make traversal harder to test and reuse.

**Current choice**

- `DependencyGraph` owns forward and reverse adjacency indexes.
- It provides direct or transitive dependency and dependent traversal.
- `CatalogService` combines graph results with status, tag, gateway, and capability rules.
- Unknown API names produce empty traversal results rather than exceptions.

**Alternatives considered**

- Traverse dependency arrays directly inside every service method.
- Add a graph database.
- Make repository methods responsible for graph queries.

**Tradeoff**

The in-memory graph duplicates a small amount of catalog indexing, but keeps traversal deterministic, isolated, and fast. A graph database would add operational complexity without value for 60 records.

**Revisit when**

Move graph construction to persistent infrastructure only if the catalog becomes too large to hold in memory or dependency updates must be queried without rebuilding indexes.

---

### Use breadth-first traversal with explicit depth

**Context**

Impact and dependency answers should distinguish direct relationships from downstream transitive relationships. Cycles must not hang the process or return the starting API as its own dependency.

**Current choice**

- Traverse breadth-first.
- Mark the root as visited before traversal.
- Track the minimum discovered depth for every result.
- Order results by depth, then API name.
- Ignore dependency names that are not present in the catalog while preserving them on the source record.

**Alternatives considered**

- Depth-first traversal.
- Return only an unordered set of API names.
- Reject the complete catalog when a dependency target is unknown.

**Tradeoff**

Breadth-first traversal uses a queue proportional to the reachable graph, but directly produces useful impact distance. Unknown references remain visible in catalog evidence without preventing unrelated queries from working.

**Revisit when**

If missing dependency targets must become catalog-quality findings, report them through a dedicated integrity assessment rather than changing traversal semantics.

---

### Normalize comparisons without normalizing stored records

**Context**

The supplied catalog contains inconsistent casing such as `production` and `Production`. User and planner filters may also use arbitrary casing.

**Current choice**

- Trim and lowercase values only at comparison boundaries.
- Preserve original catalog records for evidence and presentation.
- Treat values within one filter dimension as OR alternatives.
- Combine different filter dimensions with AND semantics.
- Require every requested tag when multiple tags are supplied.
- Sort all result collections by API name.

**Alternatives considered**

- Mutate catalog records into canonical casing during loading.
- Use case-sensitive matching.
- Apply OR semantics across all supplied filters.

**Tradeoff**

The service performs small normalization operations during queries, but avoids losing source fidelity and makes combined filters predictable.

**Revisit when**

If query volume becomes meaningful, precompute a normalized search view next to each record instead of mutating the domain data.

---

### Define active status conservatively

**Context**

Scenario S04 asks for deprecated APIs used by active APIs, but the source data does not define a formal active-status enum.

**Current choice**

An API is considered active unless its normalized status is `deprecated` or `retired`. Only direct active dependents are reported for each deprecated dependency.

**Alternatives considered**

- Treat only `production` as active.
- Include transitive consumers of deprecated APIs.
- Hard-code every current status value.

**Tradeoff**

The rule includes beta and experimental APIs as active because they still represent maintained callers. Reporting direct dependents gives concrete migration owners and avoids overstating indirect dependency evidence.

**Revisit when**

Replace this convention with an explicit lifecycle policy if the assignment data or product requirements define one.

---

### Keep capability matching deterministic and intentionally modest

**Context**

Scenario S05 requires a foundation for translating capability terms such as orders, shipping, notifications, and SMS into candidate APIs. Stage 3 must not implement natural-language planning or scenario-specific mappings.

**Current choice**

- Match normalized terms against exact API-name, domain, and tag tokens.
- Score candidates by the number of distinct matched terms.
- Order ties alphabetically.
- Return matched terms with every candidate as evidence.
- Leave dependency expansion and final capability selection to later orchestration.

**Alternatives considered**

- Substring search across every catalog field.
- Embeddings or vector search.
- Hard-code the S05 answer.
- Assign opaque field weights immediately.

**Tradeoff**

Exact token matching favors precision and explainability over recall. It may return adjacent candidates such as `carrier-rates-api` for the term `shipping`; later deterministic orchestration can use dependency relationships and planner intent to choose the final set.

**Revisit when**

Add transparent aliases or field weights only after scenario evaluation demonstrates a concrete recall problem. Embeddings remain unnecessary for the current dataset.

---

### Expose services through the application composition boundary

**Context**

Routes added in later stages need deterministic catalog behavior without constructing services themselves.

**Current choice**

- `buildApp()` creates `CatalogService` from the validated catalog repository.
- The Fastify instance exposes typed `repositories` and `services` decorators.
- Tests may inject a complete service collection when orchestration isolation requires it.

**Alternatives considered**

- Instantiate `CatalogService` inside each future route.
- Add a dependency-injection framework.
- Expose only repositories and let routes perform domain work.

**Tradeoff**

One additional application decorator establishes a clear composition root while keeping framework use minimal. Routes remain thin and deterministic logic remains independently testable.

**Revisit when**

A dedicated composition module may become useful as planner and assessment services are added, but a container framework is still unjustified.

## Stage 4 — OpenAPI inspection and rubric evaluation

### Normalize operations before applying rubric rules

**Context**

OpenAPI stores operations beneath path-item objects, while parameters may be declared at either the path or operation level. Evaluators should not repeat traversal and inheritance logic.

**Current choice**

- `OpenApiInspector` emits a deterministic list of normalized HTTP operations.
- Path-level and operation-level parameters are combined for inspection.
- Operation locations use the stable `METHOD /path` form.
- Only supported OpenAPI HTTP method keys are interpreted as operations.
- Operations are sorted by path and method before evaluation.

**Alternatives considered**

- Let each rubric rule traverse the raw document independently.
- Convert the entire document into a larger internal OpenAPI model.
- Add a full OpenAPI parser and validator dependency.

**Tradeoff**

The normalized operation view removes repeated traversal logic without hiding the raw document from rules that need schemas, servers, or components. It is intentionally smaller than a complete OpenAPI object model.

**Revisit when**

Expand the normalized model only when new deterministic rules repeatedly require the same additional derived data.

---

### Resolve only local JSON Pointer references

**Context**

Several supplied specs reuse parameters, responses, and schemas through local `$ref` values. Rules need to inspect the referenced object to avoid false findings.

**Current choice**

- Resolve references beginning with `#/` against the current document.
- Decode JSON Pointer escape sequences `~0` and `~1`.
- Leave unresolved and external references untouched.
- Use cycle-safe recursive inspection when searching for examples.

**Alternatives considered**

- Dereference the complete document eagerly.
- Support remote HTTP and file references.
- Treat every `$ref` as automatically compliant without inspecting its target.

**Tradeoff**

Local resolution covers the assignment data without network access, filesystem traversal, or a larger resolver dependency. External references are outside the current deterministic boundary.

**Revisit when**

Add a bounded external-reference resolver if future catalog specs legitimately depend on shared external documents.

---

### Implement one evaluator registry for all twelve rubric rules

**Context**

The rubric is data-driven, but each rule requires deterministic domain logic and concrete remediation.

**Current choice**

- Register one evaluator function for each rubric rule ID.
- Fail fast if the loaded rubric contains a rule without an implementation.
- Return rule-level pass/fail state, findings, remediation, severity, and weight.
- Sort findings and remediation text so repeated assessments are stable.
- Keep the evaluator functions together because they share inspection helpers but remain independently testable.

**Alternatives considered**

- One class per rule.
- A generic expression engine driven entirely by JSON.
- One monolithic assessment function with no rule boundary.

**Tradeoff**

A registry avoids twelve low-value classes and still keeps rule behavior explicit. The logic is intentionally heuristic where the rubric uses subjective terms such as “real-looking” secrets or “relevant” errors.

**Revisit when**

Split evaluators by category if the file becomes difficult to navigate or category ownership diverges.

---

### Use explicit rule interpretations for ambiguous rubric language

**Context**

Several rubric statements require operational definitions before they can be evaluated consistently.

**Current choice**

- `DOC-01`: every operation requires both non-empty `summary` and `description`.
- `DOC-02`: resolved parameters and component schema properties require descriptions.
- `DOC-03`: request bodies and body-bearing 2xx responses require an `example` or `examples` value reachable through local references.
- `SEC-02`: global or operation-level non-empty security satisfies authentication; operation-level `security: []` is treated as an explicit public declaration.
- `SEC-03`: server URLs must use HTTPS, and conservative key/value patterns identify likely secrets or PII.
- `DES-01`: literal path segments must be lowercase and hyphenated, with no trailing slash or verb-style action segment. Path-parameter casing is not treated as path-resource casing.
- `DES-02`: component schema properties default to camelCase.
- `CMP-01`: all operations require a 4xx/default response; mutating operations additionally require a 5xx/default response.
- `CMP-02`: body-bearing 2xx responses require concrete content schemas; 204 is treated as intentionally bodyless.

**Tradeoff**

These rules are reproducible and explainable, but no deterministic heuristic fully captures API-design intent. Findings should be treated as review signals rather than formal proof of correctness.

**Revisit when**

Version the interpretation policy if users need organization-specific exceptions, such as approved action endpoints or alternative property casing.

---

### Calculate scores from severity-weighted rule outcomes

**Context**

The rubric defines severity labels but does not provide numeric values. Ranking requires an explicit weighting policy.

**Current choice**

- Map `low` to 1, `medium` to 3, and `high` to 5.
- Award the rule's full weight when it passes and zero when it fails.
- Calculate category and overall scores as `earnedWeight / availableWeight * 100`.
- Round scores to the nearest integer.
- A rule fails once regardless of how many individual findings it produces.

**Alternatives considered**

- Equal weight for every rule.
- Deduct weight for every individual finding.
- Use 1/2/3 severity weights.
- Produce only letter grades or finding counts.

**Tradeoff**

The 1/3/5 mapping makes high-severity failures materially more important while preventing large APIs from being penalized repeatedly for the same class of issue. The mapping is policy, not a fact supplied by the rubric, so it is centralized and documented.

**Revisit when**

Make weights configuration-driven if rubric authors begin publishing numeric weights or need partial credit.

---

### Separate unavailable-spec outcomes from quality scores

**Context**

A missing or malformed specification cannot be fairly assigned a normal quality score. Treating it as zero would conflate artifact availability with assessed quality.

**Current choice**

`SpecAssessmentService.assess()` returns a discriminated result:

- `assessed` with score, category scores, and all twelve rule evaluations
- `unavailable/missing` when no spec file exists
- `unavailable/malformed` when the repository cannot parse or structurally validate the file

Malformed and missing outcomes are explicit and safe; parser internals are not exposed.

**Alternatives considered**

- Throw errors to every caller.
- Assign unavailable specs a score of zero.
- Exclude unavailable specs silently.

**Tradeoff**

Callers must handle a small result union, but can explain precisely why assessment was not possible.

**Revisit when**

Introduce additional unavailable reasons only when callers can act differently on them.

---

### Rank deterministically by score and API name

**Context**

Scenario S08 requires ranking all ten specs, and repeated runs must return the same order.

**Current choice**

- Assess available specs concurrently.
- Sort assessed results by descending score.
- Break equal-score ties by ascending normalized API name.
- Place unavailable results after assessed results and sort them by API name.

**Alternatives considered**

- Preserve filesystem discovery order.
- Break ties by finding count or catalog metadata.
- Parse and rank sequentially.

**Tradeoff**

Alphabetical tie-breaking is simple and stable but does not claim one equal-scoring spec is substantively better than another.

**Revisit when**

Add a secondary quality dimension only if the product explicitly requires it.

---

### Expose assessment through the existing application service boundary

**Context**

Stage 3 established typed services on the Fastify instance. Stage 4 should reuse that composition approach rather than introduce a new container.

**Current choice**

- Construct `SpecAssessmentService` from the existing spec and rubric repositories.
- Expose it as `app.services.specAssessment`.
- Keep HTTP routes out of this stage; later routes can remain thin adapters over the deterministic service.

**Tradeoff**

`ApplicationServices` grows as capabilities are added, but dependency construction remains visible and testable.

**Revisit when**

Move composition to a dedicated module if `buildApp()` becomes dominated by service wiring.

## Stage 5 — Structured planning and entity resolution

### Constrain interpretation to a validated query-plan union

**Context**

Natural-language interpretation is the only nondeterministic step in the intended request flow. Allowing model prose or an open-ended object to drive services would spread ambiguity and validation logic across the application.

**Current choice**

- `QueryPlanSchema` is a Zod discriminated union covering catalog lookup/filtering, dependency traversal, special catalog checks, capability matching, spec assessment, spec ranking, and clarification.
- The model must return one schema-conforming plan.
- Model output is parsed again locally before it can reach a resolver or service.
- Clarification is a first-class plan outcome rather than an exception.

**Alternatives considered**

- Ask the model to generate a final answer.
- Use tool-calling with one tool per service operation.
- Use one large object with many optional fields.
- Parse free-form JSON without runtime validation.

**Tradeoff**

The union requires explicit evolution when a new deterministic capability is added, but that is desirable: supported behavior remains inspectable, testable, and closed by default.

**Revisit when**

If the operation set becomes large enough that one union is difficult to maintain, split it into versioned plan families while retaining a single validated envelope.

---

### Use one structured OpenAI response and validate again locally

**Context**

The planner needs semantic interpretation but must not invent APIs, domains, tags, or spec names.

**Current choice**

- Use the OpenAI Responses API with strict JSON Schema output generated from the Zod plan schema.
- Send compact catalog- and spec-derived vocabulary with the request.
- Make exactly one model request per planning attempt.
- Apply `QueryPlanSchema.parse()` after the response, even though the API request asks for strict structured output.
- Resolve every returned entity against current repository vocabulary.

**Alternatives considered**

- Trust structured output without local parsing.
- Let the model query the catalog through multiple tool calls.
- Include full catalog records and OpenAPI documents in the planner prompt.
- Maintain model-only entity normalization.

**Tradeoff**

Including vocabulary increases prompt size modestly, but the dataset is small and this makes entity constraints explicit. Local validation and resolution intentionally duplicate some guarantees at separate trust boundaries.

**Revisit when**

If vocabulary becomes large, send compressed indexes or use a deterministic retrieval pass before planning rather than relaxing entity validation.

---

### Treat model availability as optional

**Context**

The assignment should remain usable without an API key and resilient to timeout, network failure, refusal, or invalid structured output.

**Current choice**

- `ResilientPlanner` uses the OpenAI planner when configured.
- Missing `OPENAI_API_KEY` selects the fallback immediately.
- Any primary-planner error, including timeout or schema failure, invokes the fallback.
- `OPENAI_TIMEOUT_MS` defaults to 5000 ms and is enforced with `AbortController`.
- The planner result records whether it came from `model` or `fallback`.

**Alternatives considered**

- Fail application startup without an API key.
- Surface model failures directly to the user.
- Retry the model automatically.
- Hide the interpretation source.

**Tradeoff**

Fallback behavior is intentionally narrower than model behavior, so some requests become clarification outcomes during outages. This is safer than guessing and avoids latency-amplifying retries in the request path.

**Revisit when**

Add bounded retries only if production telemetry shows transient failures and a retry remains within an explicit end-to-end latency budget.

---

### Keep fallback interpretation structural and vocabulary-driven

**Context**

A large regex or synonym map would duplicate the model, become scenario-specific, and be difficult to maintain honestly.

**Current choice**

The fallback recognizes only:

- `rank all specs`
- `assess <exact-api-name>`
- `what depends on <exact-api-name>`
- exact catalog values appearing verbatim

Everything else becomes clarification or unsupported. It does not infer synonyms or maintain a scenario-ID map.

The phrase “the billing API” is treated as ambiguous because `billing` is a tag shared by multiple APIs and no `billing-api` entity exists.

**Alternatives considered**

- Encode all ten supplied scenarios as regexes.
- Maintain synonyms such as “live” → `production`.
- Use fuzzy string matching.
- Return an empty result for unsupported language.

**Tradeoff**

The fallback has lower recall but high precision. Its behavior is predictable, explainable, and derived from current repository vocabulary.

**Revisit when**

Add a fallback phrase only when it is broadly structural, unambiguous, and demonstrably reusable beyond one scenario.

---

### Separate planning from entity resolution

**Context**

A syntactically valid plan may still contain an unknown or ambiguously named entity.

**Current choice**

- `PlannerContext` contains vocabulary derived from the catalog and discovered specs.
- `PlanResolver` canonicalizes case-insensitive exact matches.
- Unknown API names, spec names, and filter values become explicit clarification plans.
- Capability terms are restricted to exact API names, domains, or tags.
- Both model and fallback plans pass through the same resolver.

**Alternatives considered**

- Resolve entities inside each planner implementation.
- Let downstream services interpret unknown values as empty results.
- Fuzzy-match the nearest entity automatically.

**Tradeoff**

A separate resolver adds one orchestration step but prevents planner-specific semantics and makes unknown-entity behavior consistent.

**Revisit when**

If fuzzy suggestions are introduced, return candidate choices in clarification metadata rather than silently selecting one.

## Stage 6 — Assistant orchestration and HTTP API

### Keep planning, execution, and presentation as separate boundaries

**Context**

The planner interprets user language, but it must not execute catalog or OpenAPI operations. Likewise, deterministic domain services should not format user-facing prose.

**Current choice**

- `AssistantService` requests one validated plan and dispatches it to `CatalogService` or `SpecAssessmentService`.
- `AnswerPresenter` owns deterministic answer strings.
- `src/domain/result.ts` defines the transport-neutral result and evidence DTOs.
- The HTTP route performs request validation and delegates one query to the assistant service.

**Alternatives considered**

- Execute tools directly inside the planner.
- Put switch-based dispatch and prose construction in the route.
- Return raw repository/domain objects without a stable result contract.

**Tradeoff**

There are more small types and classes, but model interpretation remains isolated from deterministic execution, route code stays thin, and answer formatting can evolve without changing retrieval logic.

**Revisit when**

If additional transports are added, reuse `AssistantService` and introduce transport-specific serializers only where their response contracts differ.

---

### Return typed evidence with every successful execution

**Context**

Natural-language answers alone are difficult to inspect, test, or render in another client. The assignment also requires evidence-backed responses.

**Current choice**

Every answer result includes a discriminated evidence collection. Evidence preserves the deterministic source object for catalog records, dependency impacts, deprecated dependency usages, capability matches, and spec assessments.

Clarification outcomes contain an empty evidence tuple because no domain operation was executed.

**Alternatives considered**

- Return only prose.
- Return one untyped `data` property.
- Embed evidence details directly into answer strings.

**Tradeoff**

The response is larger, but clients receive both a human-readable answer and stable machine-readable support for that answer.

**Revisit when**

If payload size becomes material, introduce explicit evidence projections rather than exposing every domain field. The current assignment-sized data is small.

---

### Treat missing and malformed specs as domain outcomes

**Context**

A requested specification can be absent or malformed even when the service itself is healthy. Those cases were already modeled by `SpecAssessmentService`.

**Current choice**

The assistant returns missing and malformed assessments as successful answer results with assessment evidence and a deterministic explanatory message. They are not converted into HTTP 500 errors.

**Alternatives considered**

- Return HTTP 404 for a missing spec.
- Throw for malformed YAML.
- Assign unavailable specs a score of zero.

**Tradeoff**

HTTP status no longer distinguishes unavailable assessment inputs, but the response outcome and evidence do so explicitly without conflating input quality with server failure.

**Revisit when**

If the public API develops resource-oriented assessment endpoints, those endpoints may use resource-specific status codes while the conversational endpoint preserves domain outcomes.

---

### Use controlled application errors only for request and invariant failures

**Context**

The route must reject malformed input safely, and execution should fail predictably if a supposedly resolved exact lookup cannot be found.

**Current choice**

- Invalid request bodies throw `ApplicationError` with `INVALID_ASSISTANT_QUERY` and HTTP 400.
- An impossible post-resolution catalog miss throws `API_NOT_FOUND` and HTTP 404.
- Unexpected errors continue through the centralized error handler and return the existing safe HTTP 500 response.

**Alternatives considered**

- Let Zod errors escape to the generic handler.
- Return ad hoc error objects directly from the route.
- Catch all service errors and convert them to successful assistant responses.

**Tradeoff**

The conversational result union covers expected domain outcomes, while true request failures still use HTTP semantics. This creates two explicit channels rather than one ambiguous error shape.

**Revisit when**

Create additional domain error codes only as real invariant failures appear; avoid a speculative error hierarchy.

---

### Expose planner-path metadata without leaking planner internals

**Context**

Clients and tests need to know whether interpretation used the primary model or deterministic fallback, especially when no API key is configured or the model fails.

**Current choice**

Every assistant result includes:

```json
{
  "planner": {
    "source": "model"
  }
}
```

or `"fallback"`. Timeout details, model errors, prompts, and credentials are not exposed.

**Alternatives considered**

- Hide fallback use completely.
- Return provider/model/error details in the response.
- Encode source in answer prose.

**Tradeoff**

The response provides useful observability while intentionally keeping implementation and failure details private.

**Revisit when**

Operational diagnostics should go to structured logs or tracing, not an expanded public planner metadata object.

---

### Keep the HTTP endpoint thin and version-neutral for this stage

**Context**

Stage 6 requires one complete API surface rather than a collection of domain-specific endpoints.

**Current choice**

`POST /api/assistant/query` accepts exactly:

```json
{
  "query": "rank all specs"
}
```

The query must be non-empty and no longer than 4,000 characters. Unknown body properties are rejected by the strict Zod schema.

**Alternatives considered**

- Add separate catalog, dependency, and assessment routes.
- Accept arbitrary request objects.
- Put explicit versioning into the route before a compatibility requirement exists.

**Tradeoff**

One endpoint keeps the take-home focused on the assistant workflow. Future resource APIs can be added independently without changing the orchestration service.

**Revisit when**

Introduce endpoint versioning when a second incompatible public contract is actually required.

## Stage 7 — Scenario evaluation and hardening

### Separate interpretation evaluation from deterministic execution evaluation

**Context**

The ten assignment scenarios exercise both natural-language interpretation and deterministic catalog/spec behavior. A live model run alone is not a reproducible regression test because model output and external availability can vary.

**Current choice**

- `scripts/run-scenarios.ts` defaults to reviewed fixture plans for S01–S10.
- Fixture mode runs those plans through the same assistant service, catalog service, assessment service, presenter, repositories, and data used by the HTTP API.
- `--json` emits a machine-readable report.
- `--live` leaves the configured primary/fallback planner active for an optional end-to-end model run.
- The runner exits nonzero when any self-assessment fails.

**Alternatives considered**

- Treat live-model output as the only scenario test.
- Hard-code final answers in the runner without executing application services.
- Add scenario-specific production planner rules.

**Tradeoff**

Fixture mode does not measure model interpretation quality, but it gives a stable execution baseline. Live mode remains available to assess interpretation without making CI dependent on credentials, network access, cost, or model variability.

**Revisit when**

If planner evaluation becomes a product requirement, add a versioned interpretation dataset and explicit plan-level scoring rather than weakening the deterministic baseline.

---

### Keep scenario fixtures outside production planning logic

**Context**

Several scenario prompts are intentionally broader than the modest fallback planner's supported phrase set. Expanding the fallback into a scenario regex map would violate the Stage 5 architecture and duplicate model interpretation logic.

**Current choice**

Fixture plans exist only in the scenario runner. Production continues to use one constrained model call with the narrow structural fallback and post-model entity resolution.

**Tradeoff**

The fixture map must be maintained when scenario definitions change, but it remains transparent and reviewable test data rather than hidden production behavior.

---

### Present actionable assessment detail while keeping answers bounded

**Context**

S06 and S07 revealed that a score and failed-rule count were insufficient. Some rules can produce dozens of repeated findings, so rendering every item would make the human-readable answer unwieldy even though full evidence remains available structurally.

**Current choice**

- Include every failed rule ID.
- Include up to three findings and three remediation items per failed rule.
- Report the number of additional omitted items.
- Preserve complete findings and remediation arrays in assessment evidence.

**Alternatives considered**

- Return only score summaries.
- Render every finding in the prose answer.
- Ask the model to summarize deterministic findings.

**Tradeoff**

The prose answer is concise but not exhaustive. Consumers needing full detail can inspect the deterministic evidence DTO. No second model call is introduced.

---

### Treat scenario self-assessment as explicit assertions

**Context**

A scenario runner that merely prints output does not detect regressions.

**Current choice**

Each scenario has a small assertion over outcome type, plan/evidence shape, or required canonical entities. Assertions avoid snapshotting long prose while still checking the scenario's intended behavior.

S05 initially expected `notifications-api`; inspection of the catalog showed that the exact SMS capability belongs to `sms-api`. The assertion was corrected rather than changing valid catalog matching behavior.

## Stage 8 — Final supplementary deliverables

### Separate final reference documents from the historical ledger

**Context**

`DESIGN_NOTES.md` accumulated chronological implementation reasoning across all stages. That history is useful during review, but it is not the fastest entry point for a new maintainer trying to install, run, evaluate, or extend the completed system.

**Current choice**

- Retain this file as a historical implementation ledger rather than rewriting or deleting earlier reasoning.
- Replace the starter README with an implementation-facing guide covering setup, environment, commands, architecture, HTTP examples, scenario outcomes, limitations, and primary source documentation.
- Add `DECISION_LOG.md` as the concise final record of decisions that survived implementation.
- Add `FAILURE_ANALYSIS.md` for known failure modes, observed defects, residual risks, and mitigations.
- Add `SCALING_PLAN.md` for a phased path from repository-local files to validated ingestion, persistent indexes, precomputed assessments, and multi-tenant operation.

**Alternatives considered**

- Collapse every document into one very large README.
- Replace the chronological notes with only the final decision log.
- Add production infrastructure during the documentation stage.

**Tradeoff**

There is deliberate overlap between the README and specialized documents so each can stand alone for its intended reader. Cross-links and clear document roles reduce the maintenance cost. Retaining the historical ledger means some provisional language remains visible, but it accurately records how the design evolved.

**Final verification outcome**

No production-code correction was justified during Stage 8 review. The implemented architecture, command surface, scenario results, environment contract, and documented limitations are consistent with the uploaded Stage 7 source of truth.

**Revisit when**

Update the final documents whenever runtime behavior, scoring policy, deployment topology, or supported plan variants change. Keep this historical ledger append-only unless correcting a factual error.
