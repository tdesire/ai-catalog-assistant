import { z } from "zod";

const Values = z.array(z.string().trim().min(1)).min(1);

export const QueryPlanSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("catalog_lookup"), apiName: z.string().trim().min(1) }),
  z.object({
    kind: z.literal("catalog_filter"),
    domains: Values.optional(),
    statuses: Values.optional(),
    tags: Values.optional(),
    protocols: Values.optional(),
    gateways: Values.optional(),
    owners: Values.optional(),
    external: z.boolean().optional(),
    withoutGateway: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("dependency_query"),
    apiName: z.string().trim().min(1),
    direction: z.enum(["dependencies", "dependents"]),
    transitive: z.boolean().default(false),
  }),
  z.object({ kind: z.literal("external_without_gateway") }),
  z.object({ kind: z.literal("deprecated_dependencies") }),
  z.object({ kind: z.literal("capability_match"), terms: Values }),
  z.object({
    kind: z.literal("assess_spec"),
    apiName: z.string().trim().min(1),
    category: z.enum(["documentation", "security", "design", "completeness"]).optional(),
  }),
  z.object({ kind: z.literal("rank_specs") }),
  z.object({
    kind: z.literal("clarification"),
    reason: z.enum(["ambiguous", "unknown_entity", "unsupported"]),
    question: z.string().trim().min(1),
  }),
]);

export type QueryPlan = z.infer<typeof QueryPlanSchema>;

export interface PlannedQuery {
  plan: QueryPlan;
  source: "model" | "fallback";
}