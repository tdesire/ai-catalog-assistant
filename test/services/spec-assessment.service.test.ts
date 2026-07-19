import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { OpenApiDocument } from "../../src/domain/openapi/types.js";
import type { RubricRepository } from "../../src/repositories/rubric.repository.js";
import { FileRubricRepository } from "../../src/repositories/rubric.repository.js";
import { FileSpecRepository, SpecParseError, type SpecRepository } from "../../src/repositories/spec.repository.js";
import { SpecAssessmentService } from "../../src/services/spec-assessment.service.js";

const data = resolve(process.cwd(), "data");

class StubSpecRepository implements SpecRepository {
  constructor(
    private readonly names: readonly string[],
    private readonly documents: Readonly<Record<string, OpenApiDocument | "malformed" | undefined>>,
  ) {}

  listAvailableApiNames(): readonly string[] { return this.names; }
  hasSpec(apiName: string): boolean { return this.names.includes(apiName); }
  async loadSpec(apiName: string): Promise<OpenApiDocument | undefined> {
    const value = this.documents[apiName];
    if (value === "malformed") throw new SpecParseError(apiName);
    return value;
  }
}

const completeDocument: OpenApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Complete",
    version: "1.0.0",
    contact: { name: "Team" },
  },
  servers: [{ url: "https://api.example.com" }],
  security: [{ bearerAuth: [] }],
  paths: {},
  components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
};

describe("SpecAssessmentService", () => {
  it("assesses and deterministically ranks all ten supplied specs", async () => {
    const service = new SpecAssessmentService(
      await FileSpecRepository.create(resolve(data, "specs")),
      await FileRubricRepository.create(resolve(data, "rubric.json")),
    );

    const ranking = await service.rankAll();
    expect(ranking).toHaveLength(10);
    expect(ranking.every((result) => result.outcome === "assessed")).toBe(true);

    const scores = ranking.map((result) => result.outcome === "assessed" ? result.score : -1);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));

    const inventory = await service.assess("inventory-api");
    expect(inventory).toMatchObject({ apiName: "inventory-api", outcome: "assessed" });
    if (inventory.outcome === "assessed") {
      expect(inventory.categories).toHaveLength(4);
      expect(inventory.findings).toHaveLength(12);
    }
  });

  it("breaks equal-score ties by API name", async () => {
    const rubric = await FileRubricRepository.create(resolve(data, "rubric.json"));
    const service = new SpecAssessmentService(
      new StubSpecRepository(["zeta-api", "alpha-api"], {
        "zeta-api": completeDocument,
        "alpha-api": completeDocument,
      }),
      rubric,
    );

    expect((await service.rankAll()).map((result) => result.apiName))
      .toEqual(["alpha-api", "zeta-api"]);
  });

  it("returns explicit missing and malformed outcomes", async () => {
    const rubric: RubricRepository = await FileRubricRepository.create(resolve(data, "rubric.json"));
    const service = new SpecAssessmentService(
      new StubSpecRepository(["broken-api"], { "broken-api": "malformed" }),
      rubric,
    );

    await expect(service.assess("missing-api")).resolves.toMatchObject({
      outcome: "unavailable",
      reason: "missing",
    });
    await expect(service.assess("broken-api")).resolves.toMatchObject({
      outcome: "unavailable",
      reason: "malformed",
    });
  });
});
