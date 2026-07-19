import { describe, expect, it } from "vitest";
import type { CatalogApi } from "../../src/domain/catalog.js";
import type { QueryPlan } from "../../src/domain/query-plan.js";
import type { Planner } from "../../src/orchestration/planner.js";
import { AssistantService } from "../../src/services/assistant.service.js";

const api: CatalogApi = {
  name: "payments-api", domain: "Payments", status: "production", tags: ["external"],
  endpoints: 3, onboardedDate: "2024-01-01", owner: "payments-team", dependencies: ["ledger-api"], protocol: "REST", gateway: "kong",
};
const dependency: CatalogApi = { ...api, name: "ledger-api", domain: "Finance", dependencies: [] };

function service(plan: QueryPlan, source: "model" | "fallback" = "model") {
  const planner: Planner = { plan: async () => ({ plan, source }) };
  const catalog = {
    getByName: () => api,
    filter: () => [api],
    getDependencies: () => [{ api: dependency, depth: 1 }],
    getDependents: () => [{ api, depth: 1 }],
    findExternalWithoutGateway: () => [],
    findDeprecatedDependenciesUsedByActiveApis: () => [{ dependency, dependents: [api] }],
    matchCapabilities: () => [{ api, matchedTerms: ["payments"], score: 1 }],
  };
  const assessed = { apiName: "payments-api", outcome: "assessed" as const, score: 90, findings: [], categories: [] };
  const assessments = {
    assess: async () => assessed,
    assessCategory: async () => assessed,
    rankAll: async () => [assessed],
  };
  return new AssistantService(planner, catalog as never, assessments as never);
}

describe("AssistantService", () => {
  const cases: Array<[string, QueryPlan, string]> = [
    ["lookup", { kind: "catalog_lookup", apiName: "payments-api" }, "payments-api is"],
    ["filter", { kind: "catalog_filter", domains: ["Payments"] }, "1 API matched"],
    ["dependencies", { kind: "dependency_query", apiName: "payments-api", direction: "dependencies", transitive: true }, "ledger-api"],
    ["external gateway", { kind: "external_without_gateway" }, "No APIs matched"],
    ["deprecated", { kind: "deprecated_dependencies" }, "ledger-api is used by"],
    ["capability", { kind: "capability_match", terms: ["payments"] }, "Capability matches"],
    ["assessment", { kind: "assess_spec", apiName: "payments-api" }, "90/100"],
    ["ranking", { kind: "rank_specs" }, "Specification ranking"],
  ];

  it.each(cases)("executes %s plans", async (_name, plan, text) => {
    const result = await service(plan).query("request");
    expect(result.outcome).toBe("answer");
    expect(result.answer).toContain(text);
    expect(result.planner.source).toBe("model");
  });

  it("returns explicit clarification outcomes", async () => {
    const result = await service({ kind: "clarification", reason: "ambiguous", question: "Which API?" }, "fallback").query("request");
    expect(result).toMatchObject({ outcome: "clarification", answer: "Which API?", evidence: [], planner: { source: "fallback" } });
  });

  it("preserves a missing-spec outcome as evidence", async () => {
    const planner: Planner = { plan: async () => ({ plan: { kind: "assess_spec", apiName: "missing-api" }, source: "model" }) };
    const assessments = { assess: async () => ({ apiName: "missing-api", outcome: "unavailable" as const, reason: "missing" as const, message: "No spec." }) };
    const result = await new AssistantService(planner, {} as never, assessments as never).query("request");
    expect(result.answer).toBe("No spec.");
    expect(result.evidence[0]).toMatchObject({ type: "assessment", assessment: { reason: "missing" } });
  });
});