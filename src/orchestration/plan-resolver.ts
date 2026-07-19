import type { QueryPlan } from "../domain/query-plan.js";
import type { PlannerContext } from "./planner-context.js";

const normalize = (value: string): string => value.trim().toLowerCase();

function canonical(value: string, allowed: readonly string[]): string | undefined {
  const target = normalize(value);
  return allowed.find((candidate) => normalize(candidate) === target);
}

function clarification(reason: "ambiguous" | "unknown_entity" | "unsupported", question: string): QueryPlan {
  return { kind: "clarification", reason, question };
}

export class PlanResolver {
  constructor(private readonly context: PlannerContext) {}

  resolve(plan: QueryPlan): QueryPlan {
    switch (plan.kind) {
      case "catalog_lookup": {
        const apiName = canonical(plan.apiName, this.context.apiNames);
        return apiName
          ? { ...plan, apiName }
          : clarification("unknown_entity", `Which catalog API did you mean by "${plan.apiName}"?`);
      }
      case "dependency_query": {
        const apiName = canonical(plan.apiName, this.context.apiNames);
        return apiName
          ? { ...plan, apiName }
          : clarification("unknown_entity", `Which catalog API did you mean by "${plan.apiName}"?`);
      }
      case "assess_spec": {
        const apiName = canonical(plan.apiName, this.context.specApiNames);
        return apiName
          ? { ...plan, apiName }
          : clarification("unknown_entity", `Which API specification should I assess? "${plan.apiName}" is not available.`);
      }
      case "catalog_filter": {
        const fields = [
          ["domains", this.context.domains],
          ["statuses", this.context.statuses],
          ["tags", this.context.tags],
          ["protocols", this.context.protocols],
          ["gateways", this.context.gateways],
          ["owners", this.context.owners],
        ] as const;
        const resolved: Record<string, unknown> = { ...plan };
        for (const [field, allowed] of fields) {
          const values = plan[field];
          if (!values) continue;
          const mapped = values.map((value) => canonical(value, allowed));
          const missing = values.filter((_, index) => !mapped[index]);
          if (missing.length > 0) {
            return clarification("unknown_entity", `I could not match ${missing.join(", ")} to known catalog ${field}.`);
          }
          resolved[field] = mapped;
        }
        return resolved as QueryPlan;
      }
      case "capability_match": {
        const allowed = [...this.context.apiNames, ...this.context.domains, ...this.context.tags];
        const terms = plan.terms.map((term) => canonical(term, allowed)).filter((value): value is string => Boolean(value));
        return terms.length > 0
          ? { ...plan, terms: [...new Set(terms)].sort((a, b) => a.localeCompare(b)) }
          : clarification("unknown_entity", "Which catalog capabilities or exact API names should I match?");
      }
      default:
        return plan;
    }
  }
}