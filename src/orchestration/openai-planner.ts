import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { QueryPlanSchema, type PlannedQuery } from "../domain/query-plan.js";
import type { Planner } from "./planner.js";
import type { PlannerContext } from "./planner-context.js";
import { PlanResolver } from "./plan-resolver.js";

const ModelPlanSchema = z.object({
  kind: z.enum([
    "catalog_lookup",
    "catalog_filter",
    "dependency_query",
    "external_without_gateway",
    "deprecated_dependencies",
    "capability_match",
    "assess_spec",
    "rank_specs",
    "clarification",
  ]),
  apiName: z.string().nullable(),
  domains: z.array(z.string()).nullable(),
  statuses: z.array(z.string()).nullable(),
  tags: z.array(z.string()).nullable(),
  protocols: z.array(z.string()).nullable(),
  gateways: z.array(z.string()).nullable(),
  owners: z.array(z.string()).nullable(),
  external: z.boolean().nullable(),
  withoutGateway: z.boolean().nullable(),
  direction: z.enum(["dependencies", "dependents"]).nullable(),
  transitive: z.boolean().nullable(),
  terms: z.array(z.string()).nullable(),
  category: z.enum(["documentation", "security", "design", "completeness"]).nullable(),
  reason: z.enum(["ambiguous", "unknown_entity", "unsupported"]).nullable(),
  question: z.string().nullable(),
});

const ModelPlanEnvelopeSchema = z.object({ plan: ModelPlanSchema });

function removeNulls(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).filter(([, fieldValue]) => fieldValue !== null),
  );
}

export interface StructuredPlanClient {
  createPlan(input: string, context: PlannerContext, signal: AbortSignal): Promise<unknown>;
}

export class OpenAiStructuredPlanClient implements StructuredPlanClient {
  private readonly client: OpenAI;

  constructor(apiKey: string, private readonly model: string) {
    this.client = new OpenAI({ apiKey });
  }

  async createPlan(input: string, context: PlannerContext, signal: AbortSignal): Promise<unknown> {
    const response = await this.client.responses.parse({
      model: this.model,
      input: [
        {
          role: "system",
          content: `Interpret the request into one query plan. Use only exact entities from the supplied vocabulary. Never invent entities. Use clarification when ambiguous. Set fields irrelevant to the selected kind to null. Vocabulary: ${JSON.stringify(context)}`,
        },
        { role: "user", content: input },
      ],
      text: {
        format: zodTextFormat(ModelPlanEnvelopeSchema, "query_plan"),
      },
    }, { signal });

    if (!response.output_parsed) {
      throw new Error("The model did not return a structured query plan.");
    }

    return removeNulls(response.output_parsed.plan);
  }
}

export class OpenAiPlanner implements Planner {
  private readonly resolver: PlanResolver;

  constructor(
    private readonly client: StructuredPlanClient,
    private readonly context: PlannerContext,
    private readonly timeoutMs: number,
  ) {
    this.resolver = new PlanResolver(context);
  }

  async plan(input: string): Promise<PlannedQuery> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const raw = await this.client.createPlan(input, this.context, controller.signal);
      const plan = QueryPlanSchema.parse(raw);
      return { plan: this.resolver.resolve(plan), source: "model" };
    } finally {
      clearTimeout(timeout);
    }
  }
}