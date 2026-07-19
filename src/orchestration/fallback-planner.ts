import type { PlannedQuery, QueryPlan } from "../domain/query-plan.js";
import type { Planner } from "./planner.js";
import type { PlannerContext } from "./planner-context.js";
import { PlanResolver } from "./plan-resolver.js";

const normalize = (value: string): string => value.trim().toLowerCase();

function exactPhraseValue(input: string, values: readonly string[]): readonly string[] {
  const normalized = normalize(input);
  return values.filter((value) => {
    const escaped = normalize(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9-])${escaped}($|[^a-z0-9-])`, "i").test(normalized);
  });
}

export class FallbackPlanner implements Planner {
  private readonly resolver: PlanResolver;

  constructor(private readonly context: PlannerContext) {
    this.resolver = new PlanResolver(context);
  }

  async plan(input: string): Promise<PlannedQuery> {
    const normalized = normalize(input);
    let plan: QueryPlan;

    if (/^rank all (the )?specs(?:ifications)?[.!?]*$/i.test(normalized)) {
      plan = { kind: "rank_specs" };
    } else if (/^is the .+ api any good[.!?]*$/i.test(normalized)) {
      plan = {
        kind: "clarification",
        reason: "ambiguous",
        question: "Please provide the exact catalog API name you want assessed.",
      };
    } else {
      const assess = normalized.match(/^assess\s+([a-z0-9-]+)[.!?]*$/i);
      const depends = normalized.match(/^what depends on\s+(?:the\s+)?([a-z0-9-]+)[.!?]*$/i);
      if (assess) {
        plan = { kind: "assess_spec", apiName: assess[1] };
      } else if (depends) {
        plan = { kind: "dependency_query", apiName: depends[1], direction: "dependents", transitive: true };
      } else {
        const domains = exactPhraseValue(input, this.context.domains);
        const statuses = exactPhraseValue(input, this.context.statuses);
        const tags = exactPhraseValue(input, this.context.tags);
        const protocols = exactPhraseValue(input, this.context.protocols);
        const gateways = exactPhraseValue(input, this.context.gateways);
        const owners = exactPhraseValue(input, this.context.owners);
        const apiNames = exactPhraseValue(input, this.context.apiNames);

        if (apiNames.length === 1 && domains.length + statuses.length + tags.length + protocols.length + gateways.length + owners.length === 0) {
          plan = { kind: "catalog_lookup", apiName: apiNames[0] };
        } else if (domains.length || statuses.length || tags.length || protocols.length || gateways.length || owners.length) {
          plan = { kind: "catalog_filter", domains: [...domains], statuses: [...statuses], tags: [...tags], protocols: [...protocols], gateways: [...gateways], owners: [...owners] };
        } else {
          plan = {
            kind: "clarification",
            reason: "unsupported",
            question: "Please name an exact catalog API/value, ask to assess an exact API, ask what depends on an exact API, or ask to rank all specs.",
          };
        }
      }
    }

    return { plan: this.resolver.resolve(plan), source: "fallback" };
  }
}