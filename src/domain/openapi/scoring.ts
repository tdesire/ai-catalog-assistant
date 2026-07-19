import type {
  Rubric,
  RubricCategoryId,
  RubricSeverity,
} from "../rubric.js";

export const SeverityWeights: Readonly<Record<RubricSeverity, number>> = {
  low: 1,
  medium: 3,
  high: 5,
};

export interface RuleEvaluation {
  ruleId: string;
  categoryId: RubricCategoryId;
  passed: boolean;
  severity: RubricSeverity;
  weight: number;
  findings: readonly string[];
  remediation: readonly string[];
}

export interface CategoryScore {
  categoryId: RubricCategoryId;
  score: number;
  earnedWeight: number;
  availableWeight: number;
  failedRuleIds: readonly string[];
}

export interface AssessmentScore {
  score: number;
  earnedWeight: number;
  availableWeight: number;
  categories: readonly CategoryScore[];
}

function normalizedScore(earned: number, available: number): number {
  if (available === 0) return 100;
  return Math.round((earned / available) * 100);
}

export function calculateAssessmentScore(
  rubric: Rubric,
  evaluations: readonly RuleEvaluation[],
): AssessmentScore {
  const byRuleId = new Map(evaluations.map((evaluation) => [evaluation.ruleId, evaluation]));

  const categories = rubric.categories.map((category): CategoryScore => {
    const categoryEvaluations = category.rules.map((rule) => {
      const evaluation = byRuleId.get(rule.id);
      if (!evaluation) throw new Error(`Missing evaluation for rubric rule ${rule.id}`);
      return evaluation;
    });

    const availableWeight = categoryEvaluations.reduce((sum, item) => sum + item.weight, 0);
    const earnedWeight = categoryEvaluations.reduce(
      (sum, item) => sum + (item.passed ? item.weight : 0),
      0,
    );

    return {
      categoryId: category.id,
      score: normalizedScore(earnedWeight, availableWeight),
      earnedWeight,
      availableWeight,
      failedRuleIds: categoryEvaluations
        .filter((item) => !item.passed)
        .map((item) => item.ruleId)
        .sort(),
    };
  });

  const availableWeight = categories.reduce((sum, category) => sum + category.availableWeight, 0);
  const earnedWeight = categories.reduce((sum, category) => sum + category.earnedWeight, 0);

  return {
    score: normalizedScore(earnedWeight, availableWeight),
    earnedWeight,
    availableWeight,
    categories,
  };
}
