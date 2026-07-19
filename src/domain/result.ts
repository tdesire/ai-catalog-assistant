import type { CatalogApi, CapabilityMatch, DeprecatedDependencyUsage, DependencyImpact } from "./catalog.js";
import type { QueryPlan } from "./query-plan.js";
import type { SpecAssessmentResult } from "../services/spec-assessment.service.js";

export type PlannerSource = "model" | "fallback";

export interface PlannerMetadata { source: PlannerSource; }
export interface ApiEvidence { type: "api"; api: CatalogApi; }
export interface DependencyEvidence { type: "dependency"; impact: DependencyImpact; }
export interface DeprecatedDependencyEvidence { type: "deprecated_dependency"; usage: DeprecatedDependencyUsage; }
export interface CapabilityEvidence { type: "capability_match"; match: CapabilityMatch; }
export interface AssessmentEvidence { type: "assessment"; assessment: SpecAssessmentResult; }
export type Evidence = ApiEvidence | DependencyEvidence | DeprecatedDependencyEvidence | CapabilityEvidence | AssessmentEvidence;

export interface AnswerResult {
  outcome: "answer";
  plan: QueryPlan;
  answer: string;
  evidence: readonly Evidence[];
  planner: PlannerMetadata;
}

export interface ClarificationResult {
  outcome: "clarification";
  plan: Extract<QueryPlan, { kind: "clarification" }>;
  answer: string;
  evidence: readonly [];
  planner: PlannerMetadata;
}

export type AssistantResult = AnswerResult | ClarificationResult;