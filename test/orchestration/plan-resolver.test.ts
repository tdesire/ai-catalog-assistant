import { describe, expect, it } from "vitest";
import { PlanResolver } from "../../src/orchestration/plan-resolver.js";
import type { PlannerContext } from "../../src/orchestration/planner-context.js";

const context: PlannerContext = {
  apiNames: ["invoicing-api", "ledger-api", "payments-api"],
  domains: ["Finance", "Payments"],
  statuses: ["production", "deprecated"],
  tags: ["billing", "payments"],
  protocols: ["REST"],
  gateways: ["kong-prod"],
  owners: ["team-billing"],
  specApiNames: ["payments-api"],
};

describe("PlanResolver", () => {
  const resolver = new PlanResolver(context);

  it("canonicalizes known entities", () => {
    expect(resolver.resolve({
      kind: "catalog_filter",
      domains: ["payments"],
      statuses: ["Production"],
    })).toEqual({
      kind: "catalog_filter",
      domains: ["Payments"],
      statuses: ["production"],
    });
  });

  it("returns clarification for an unknown API", () => {
    expect(resolver.resolve({
      kind: "dependency_query",
      apiName: "missing-api",
      direction: "dependents",
      transitive: true,
    })).toMatchObject({
      kind: "clarification",
      reason: "unknown_entity",
    });
  });

  it("does not guess an unavailable spec", () => {
    expect(resolver.resolve({
      kind: "assess_spec",
      apiName: "billing-api",
    })).toMatchObject({
      kind: "clarification",
      reason: "unknown_entity",
    });
  });
});