import { describe, expect, it } from "vitest";
import { FallbackPlanner } from "../../src/orchestration/fallback-planner.js";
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

describe("FallbackPlanner", () => {
  const planner = new FallbackPlanner(context);

  it("recognizes rank all specs", async () => {
    await expect(planner.plan("Rank all specs")).resolves.toEqual({
      source: "fallback",
      plan: { kind: "rank_specs" },
    });
  });

  it("recognizes exact dependency and assessment forms", async () => {
    await expect(planner.plan("what depends on ledger-api")).resolves.toMatchObject({
      plan: { kind: "dependency_query", apiName: "ledger-api" },
    });
    await expect(planner.plan("assess payments-api")).resolves.toMatchObject({
      plan: { kind: "assess_spec", apiName: "payments-api" },
    });
  });

  it("recognizes exact catalog-derived domains", async () => {
    await expect(planner.plan("Show production APIs in Payments")).resolves.toMatchObject({
      plan: {
        kind: "catalog_filter",
        domains: ["Payments"],
        statuses: ["production"],
      },
    });
  });

  it("asks for clarification on ambiguous billing wording", async () => {
    await expect(planner.plan("Is the billing API any good?")).resolves.toMatchObject({
      plan: { kind: "clarification", reason: "ambiguous" },
    });
  });

  it("returns unsupported clarification for low-confidence wording", async () => {
    await expect(planner.plan("Find something useful")).resolves.toMatchObject({
      plan: { kind: "clarification", reason: "unsupported" },
    });
  });
});