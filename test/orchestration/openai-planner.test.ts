import { describe, expect, it, vi } from "vitest";
import { OpenAiPlanner, type StructuredPlanClient } from "../../src/orchestration/openai-planner.js";
import { FallbackPlanner } from "../../src/orchestration/fallback-planner.js";
import { ResilientPlanner } from "../../src/orchestration/planner.js";
import type { PlannerContext } from "../../src/orchestration/planner-context.js";

const context: PlannerContext = {
  apiNames: ["ledger-api", "payments-api"],
  domains: ["Payments"],
  statuses: ["production"],
  tags: ["payments"],
  protocols: ["REST"],
  gateways: ["kong-prod"],
  owners: ["team-payments"],
  specApiNames: ["payments-api"],
};

function client(result: unknown): StructuredPlanClient {
  return { createPlan: vi.fn().mockResolvedValue(result) };
}

describe("OpenAiPlanner", () => {
  it("accepts valid structured output and resolves entities", async () => {
    const planner = new OpenAiPlanner(client({
      kind: "dependency_query",
      apiName: "LEDGER-API",
      direction: "dependents",
      transitive: true,
    }), context, 100);

    await expect(planner.plan("impact")).resolves.toEqual({
      source: "model",
      plan: {
        kind: "dependency_query",
        apiName: "ledger-api",
        direction: "dependents",
        transitive: true,
      },
    });
  });

  it("falls back when model output is invalid", async () => {
    const primary = new OpenAiPlanner(client({ kind: "invented" }), context, 100);
    const planner = new ResilientPlanner(primary, new FallbackPlanner(context));
    await expect(planner.plan("rank all specs")).resolves.toEqual({
      source: "fallback",
      plan: { kind: "rank_specs" },
    });
  });

  it("falls back on model failure", async () => {
    const failing: StructuredPlanClient = {
      createPlan: vi.fn().mockRejectedValue(new Error("network")),
    };
    const planner = new ResilientPlanner(
      new OpenAiPlanner(failing, context, 100),
      new FallbackPlanner(context),
    );
    await expect(planner.plan("what depends on ledger-api")).resolves.toMatchObject({
      source: "fallback",
      plan: { kind: "dependency_query" },
    });
  });

  it("aborts and falls back after timeout", async () => {
    const hanging: StructuredPlanClient = {
      createPlan: vi.fn((_input, _context, signal) => new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")));
      })),
    };
    const planner = new ResilientPlanner(
      new OpenAiPlanner(hanging, context, 5),
      new FallbackPlanner(context),
    );
    await expect(planner.plan("rank all specs")).resolves.toMatchObject({
      source: "fallback",
      plan: { kind: "rank_specs" },
    });
  });


  it("uses fallback directly when no model planner is configured", async () => {
    const planner = new ResilientPlanner(undefined, new FallbackPlanner(context));
    await expect(planner.plan("rank all specs")).resolves.toEqual({
      source: "fallback",
      plan: { kind: "rank_specs" },
    });
  });

});