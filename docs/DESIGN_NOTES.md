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
