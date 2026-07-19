import { describe, expect, it } from "vitest";
import { AnswerPresenter } from "../../src/presentation/answer-presenter.js";

describe("AnswerPresenter", () => {
  it("formats no-result responses deterministically", () => {
    expect(new AnswerPresenter().catalogList("the requested filters", [])).toBe("No APIs matched the requested filters.");
  });
});
it("includes concrete findings and remediation in assessment answers", () => {
  const answer = new AnswerPresenter().assessment({
    apiName: "inventory-api",
    outcome: "assessed",
    score: 74,
    categories: [],
    findings: [
      {
        ruleId: "DOC-01",
        categoryId: "documentation",
        passed: false,
        severity: "medium",
        weight: 3,
        findings: ["GET /stock is missing a description."],
        remediation: ["Add a behavioral description to GET /stock."],
      },
    ],
  });

  expect(answer).toContain("DOC-01");
  expect(answer).toContain("GET /stock is missing a description.");
  expect(answer).toContain("Remediation: Add a behavioral description to GET /stock.");
  expect(answer).not.toContain("undefined");
});