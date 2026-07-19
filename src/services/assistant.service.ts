import { ApplicationError } from "../errors/application-error.js";
import type { AssistantResult, Evidence } from "../domain/result.js";
import type { QueryPlan } from "../domain/query-plan.js";
import type { Planner } from "../orchestration/planner.js";
import { AnswerPresenter } from "../presentation/answer-presenter.js";
import type { CatalogService } from "./catalog.service.js";
import type { SpecAssessmentService } from "./spec-assessment.service.js";

export class AssistantService {
  constructor(
    private readonly planner: Planner,
    private readonly catalog: CatalogService,
    private readonly assessments: SpecAssessmentService,
    private readonly presenter = new AnswerPresenter(),
  ) {}

  async query(input: string): Promise<AssistantResult> {
    const planned = await this.planner.plan(input);
    const plan = planned.plan;
    const planner = { source: planned.source } as const;
    if (plan.kind === "clarification") return { outcome: "clarification", plan, answer: this.presenter.clarification(plan), evidence: [], planner };
    const executed = await this.execute(plan);
    return { outcome: "answer", plan, ...executed, planner };
  }

  private async execute(plan: Exclude<QueryPlan, { kind: "clarification" }>): Promise<{ answer: string; evidence: readonly Evidence[] }> {
    switch (plan.kind) {
      case "catalog_lookup": {
        const api = this.catalog.getByName(plan.apiName);
        if (!api) throw new ApplicationError({ statusCode: 404, code: "API_NOT_FOUND", message: `Catalog API ${plan.apiName} was not found.` });
        return { answer: this.presenter.catalogLookup(api), evidence: [{ type: "api", api }] };
      }
      case "catalog_filter": {
        const apis = this.catalog.filter(plan);
        return { answer: this.presenter.catalogList("the requested filters", apis), evidence: apis.map((api) => ({ type: "api" as const, api })) };
      }
      case "dependency_query": {
        const impacts = plan.direction === "dependencies" ? this.catalog.getDependencies(plan.apiName, plan.transitive) : this.catalog.getDependents(plan.apiName, plan.transitive);
        return { answer: this.presenter.dependencies(plan.apiName, plan.direction, impacts, plan.transitive), evidence: impacts.map((impact) => ({ type: "dependency" as const, impact })) };
      }
      case "external_without_gateway": {
        const apis = this.catalog.findExternalWithoutGateway();
        return { answer: this.presenter.catalogList("external APIs without a gateway", apis), evidence: apis.map((api) => ({ type: "api" as const, api })) };
      }
      case "deprecated_dependencies": {
        const usages = this.catalog.findDeprecatedDependenciesUsedByActiveApis();
        return { answer: this.presenter.deprecated(usages), evidence: usages.map((usage) => ({ type: "deprecated_dependency" as const, usage })) };
      }
      case "capability_match": {
        const matches = this.catalog.matchCapabilities(plan.terms);
        return { answer: this.presenter.capabilities(matches), evidence: matches.map((match) => ({ type: "capability_match" as const, match })) };
      }
      case "assess_spec": {
        const assessment = plan.category ? await this.assessments.assessCategory(plan.apiName, plan.category) : await this.assessments.assess(plan.apiName);
        return { answer: this.presenter.assessment(assessment), evidence: [{ type: "assessment", assessment }] };
      }
      case "rank_specs": {
        const results = await this.assessments.rankAll();
        return { answer: this.presenter.ranking(results), evidence: results.map((assessment) => ({ type: "assessment" as const, assessment })) };
      }
    }
  }
}
