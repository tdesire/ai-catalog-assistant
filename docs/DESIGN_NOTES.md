# Design Notes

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
