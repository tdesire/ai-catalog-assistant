import { describe, expect, it } from "vitest";
import { AnswerPresenter } from "../../src/presentation/answer-presenter.js";

describe("AnswerPresenter", () => {
  it("formats no-result responses deterministically", () => {
    expect(new AnswerPresenter().catalogList("the requested filters", [])).toBe("No APIs matched the requested filters.");
  });
});