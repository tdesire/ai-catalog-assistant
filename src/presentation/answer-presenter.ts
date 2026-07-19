import type { CatalogApi, CapabilityMatch, DeprecatedDependencyUsage, DependencyImpact } from "../domain/catalog.js";
import type { QueryPlan } from "../domain/query-plan.js";
import type { SpecAssessmentResult } from "../services/spec-assessment.service.js";

const names = (apis: readonly CatalogApi[]): string => apis.map((api) => api.name).join(", ");

export class AnswerPresenter {
  clarification(plan: Extract<QueryPlan, { kind: "clarification" }>): string { return plan.question; }

  catalogLookup(api: CatalogApi): string {
    return `${api.name} is a ${api.status} ${api.protocol} API in the ${api.domain} domain, owned by ${api.owner ?? "no assigned owner"}.`;
  }

  catalogList(label: string, apis: readonly CatalogApi[]): string {
    return apis.length === 0 ? `No APIs matched ${label}.` : `${apis.length} API${apis.length === 1 ? "" : "s"} matched ${label}: ${names(apis)}.`;
  }

  dependencies(apiName: string, direction: "dependencies" | "dependents", impacts: readonly DependencyImpact[], transitive: boolean): string {
    const label = direction === "dependencies" ? "dependencies" : "dependents";
    if (impacts.length === 0) return `${apiName} has no ${transitive ? "known direct or transitive " : "known direct "}${label}.`;
    return `${apiName} has ${impacts.length} ${transitive ? "direct or transitive " : "direct "}${label}: ${impacts.map(({ api, depth }) => `${api.name} (depth ${depth})`).join(", ")}.`;
  }

  deprecated(usages: readonly DeprecatedDependencyUsage[]): string {
    if (usages.length === 0) return "No active APIs use deprecated dependencies.";
    return usages.map(({ dependency, dependents }) => `${dependency.name} is used by ${names(dependents)}`).join("; ") + ".";
  }

  capabilities(matches: readonly CapabilityMatch[]): string {
    if (matches.length === 0) return "No APIs matched the requested capabilities.";
    return `Capability matches: ${matches.map(({ api, matchedTerms }) => `${api.name} (${matchedTerms.join(", ")})`).join("; ")}.`;
  }

  assessment(result: SpecAssessmentResult): string {
    if (result.outcome === "unavailable") return result.message;

    const failed = result.findings.filter((finding) => !finding.passed);
    if (failed.length === 0) {
      return `${result.apiName} scored ${result.score}/100 and passed all evaluated rubric rules.`;
    }

    const summarize = (items: readonly string[]): string => {
      const shown = items.slice(0, 3);
      const remaining = items.length - shown.length;
      return `${shown.join(" | ")}${remaining > 0 ? ` | +${remaining} more` : ""}`;
    };

    const details = failed.map((finding) =>
      `${finding.ruleId} — Findings: ${summarize(finding.findings)}. Remediation: ${summarize(finding.remediation)}`
    );

    return `${result.apiName} scored ${result.score}/100 with ${failed.length} failed rubric rule${failed.length === 1 ? "" : "s"}: ${details.join("; ")}.`;
  }

  ranking(results: readonly SpecAssessmentResult[]): string {
    if (results.length === 0) return "No OpenAPI specifications are available to rank.";
    return `Specification ranking: ${results.map((result, index) => result.outcome === "assessed" ? `${index + 1}. ${result.apiName} (${result.score})` : `${index + 1}. ${result.apiName} (${result.reason})`).join("; ")}.`;
  }
}