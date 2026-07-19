import type { RubricCategoryId } from "../domain/rubric.js";
import { evaluateOpenApiDocument } from "../domain/openapi/evaluators.js";
import { calculateAssessmentScore, type AssessmentScore, type RuleEvaluation } from "../domain/openapi/scoring.js";
import type { RubricRepository } from "../repositories/rubric.repository.js";
import { SpecParseError, type SpecRepository } from "../repositories/spec.repository.js";

export type AssessmentUnavailableReason = "missing" | "malformed";

export interface SpecAssessment {
  apiName: string;
  outcome: "assessed";
  score: number;
  findings: readonly RuleEvaluation[];
  categories: AssessmentScore["categories"];
}

export interface UnavailableSpecAssessment {
  apiName: string;
  outcome: "unavailable";
  reason: AssessmentUnavailableReason;
  message: string;
}

export type SpecAssessmentResult = SpecAssessment | UnavailableSpecAssessment;

export class SpecAssessmentService {
  constructor(
    private readonly specs: SpecRepository,
    private readonly rubrics: RubricRepository,
  ) {}

  async assess(apiName: string): Promise<SpecAssessmentResult> {
    const normalized = apiName.trim().toLowerCase();
    try {
      const document = await this.specs.loadSpec(normalized);
      if (!document) {
        return {
          apiName: normalized,
          outcome: "unavailable",
          reason: "missing",
          message: `No OpenAPI specification is available for ${normalized}.`,
        };
      }

      const rubric = this.rubrics.getRubric();
      const findings = evaluateOpenApiDocument(document, rubric);
      const score = calculateAssessmentScore(rubric, findings);
      return {
        apiName: normalized,
        outcome: "assessed",
        score: score.score,
        findings,
        categories: score.categories,
      };
    } catch (error) {
      if (error instanceof SpecParseError) {
        return {
          apiName: normalized,
          outcome: "unavailable",
          reason: "malformed",
          message: `The OpenAPI specification for ${normalized} could not be parsed or inspected.`,
        };
      }
      throw error;
    }
  }

  async rankAll(): Promise<readonly SpecAssessmentResult[]> {
    const results = await Promise.all(
      this.specs.listAvailableApiNames().map((apiName) => this.assess(apiName)),
    );

    return results.sort((a, b) => {
      if (a.outcome !== b.outcome) return a.outcome === "assessed" ? -1 : 1;
      if (a.outcome === "assessed" && b.outcome === "assessed") {
        return b.score - a.score || a.apiName.localeCompare(b.apiName);
      }
      return a.apiName.localeCompare(b.apiName);
    });
  }

  async assessCategory(apiName: string, categoryId: RubricCategoryId): Promise<SpecAssessmentResult> {
    const result = await this.assess(apiName);
    if (result.outcome === "unavailable") return result;
    return {
      ...result,
      findings: result.findings.filter((finding) => finding.categoryId === categoryId),
      categories: result.categories.filter((category) => category.categoryId === categoryId),
    };
  }
}