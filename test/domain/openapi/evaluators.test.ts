import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import { evaluateOpenApiDocument } from "../../../src/domain/openapi/evaluators.js";
import { FileRubricRepository } from "../../../src/repositories/rubric.repository.js";
import { FileSpecRepository } from "../../../src/repositories/spec.repository.js";

const data = resolve(process.cwd(), "data");

describe("OpenAPI rubric evaluators", () => {
  it("evaluates every rubric rule and reports known inventory findings with fixes", async () => {
    const rubrics = await FileRubricRepository.create(resolve(data, "rubric.json"));
    const specs = await FileSpecRepository.create(resolve(data, "specs"));
    const document = await specs.loadSpec("inventory-api");
    expect(document).toBeDefined();

    const results = evaluateOpenApiDocument(document!, rubrics.getRubric());
    expect(results).toHaveLength(12);
    expect(results.map((result) => result.ruleId)).toEqual([
      "DOC-01", "DOC-02", "DOC-03",
      "SEC-01", "SEC-02", "SEC-03",
      "DES-01", "DES-02", "DES-03",
      "CMP-01", "CMP-02", "CMP-03",
    ]);

    const documentation = results.find((result) => result.ruleId === "DOC-01");
    expect(documentation?.passed).toBe(false);
    expect(documentation?.findings).toContain("GET /stock is missing description.");
    expect(documentation?.remediation[0]).toMatch(/Add a concise summary and behavioral description/);

    const metadata = results.find((result) => result.ruleId === "CMP-03");
    expect(metadata?.findings[0]).toContain("info.contact");
  });

  it("detects the supplied shipping spec security failures", async () => {
    const rubrics = await FileRubricRepository.create(resolve(data, "rubric.json"));
    const specs = await FileSpecRepository.create(resolve(data, "specs"));
    const document = await specs.loadSpec("shipping-api");
    const results = evaluateOpenApiDocument(document!, rubrics.getRubric());

    expect(results.find((result) => result.ruleId === "SEC-01")?.passed).toBe(false);
    expect(results.find((result) => result.ruleId === "SEC-02")?.findings.length).toBeGreaterThan(0);
    expect(results.find((result) => result.ruleId === "SEC-03")?.findings)
      .toContain("Server URL http://api.example.com/v1 does not use HTTPS.");
  });
});