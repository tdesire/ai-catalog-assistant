import { describe, expect, it } from "vitest";
import type { Rubric } from "../../../src/domain/rubric.js";
import { calculateAssessmentScore, SeverityWeights } from "../../../src/domain/openapi/scoring.js";

const rubric: Rubric = {
  version: "1",
  description: "test",
  categories: [
    {
      id: "documentation",
      name: "Documentation",
      rules: [
        { id: "DOC-01", title: "A", severity: "high", description: "A", example: "A" },
        { id: "DOC-02", title: "B", severity: "low", description: "B", example: "B" },
      ],
    },
  ],
};

describe("calculateAssessmentScore", () => {
  it("uses severity weights and produces normalized category and total scores", () => {
    expect(SeverityWeights).toEqual({ low: 1, medium: 3, high: 5 });
    const score = calculateAssessmentScore(rubric, [
      {
        ruleId: "DOC-01",
        categoryId: "documentation",
        passed: false,
        severity: "high",
        weight: 5,
        findings: ["failed"],
        remediation: ["fix"],
      },
      {
        ruleId: "DOC-02",
        categoryId: "documentation",
        passed: true,
        severity: "low",
        weight: 1,
        findings: [],
        remediation: [],
      },
    ]);

    expect(score).toMatchObject({ score: 17, earnedWeight: 1, availableWeight: 6 });
    expect(score.categories[0]).toMatchObject({ score: 17, failedRuleIds: ["DOC-01"] });
  });
});