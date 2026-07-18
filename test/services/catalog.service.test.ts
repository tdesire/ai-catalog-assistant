import { resolve } from "node:path";

import {
  beforeAll,
  describe,
  expect,
  it,
} from "vitest";

import type {
  CatalogApi,
  CatalogVocabulary,
} from "../../src/domain/catalog.js";
import type { CatalogRepository } from "../../src/repositories/catalog.repository.js";
import { FileCatalogRepository } from "../../src/repositories/catalog.repository.js";
import { CatalogService } from "../../src/services/catalog.service.js";

class InMemoryCatalogRepository implements CatalogRepository {
  constructor(private readonly apis: readonly CatalogApi[]) {}

  list(): readonly CatalogApi[] {
    return this.apis;
  }

  findByName(name: string): CatalogApi | undefined {
    const normalized = name.trim().toLowerCase();
    return this.apis.find((api) => api.name.toLowerCase() === normalized);
  }

  getVocabulary(): CatalogVocabulary {
    return {
      apiNames: [],
      domains: [],
      statuses: [],
      tags: [],
      protocols: [],
      gateways: [],
      owners: [],
    };
  }
}

function names(apis: readonly CatalogApi[]): readonly string[] {
  return apis.map((api) => api.name);
}

describe("CatalogService assignment scenarios", () => {
  let service: CatalogService;

  beforeAll(async () => {
    const repository = await FileCatalogRepository.create(
      resolve(process.cwd(), "data/catalog.json"),
    );
    service = new CatalogService(repository);
  });

  it("S01 finds production-ready payment APIs with normalized filters", () => {
    expect(
      names(service.filter({
        domains: ["payments"],
        statuses: ["PRODUCTION"],
      })),
    ).toEqual([
      "fx-rates-api",
      "ledger-api",
      "payments-api",
      "payouts-api",
    ]);
  });

  it("S02 returns direct and transitive reverse impact", () => {
    expect(
      service.getDependents("ledger-api").map(({ api }) => api.name),
    ).toEqual([
      "gift-cards-api",
      "invoicing-api",
      "loyalty-rewards-api",
      "payments-api",
      "payouts-api",
      "points-api",
      "refunds-api",
    ]);

    const transitive = service.getDependents("ledger-api", true);
    expect(transitive.length).toBeGreaterThan(7);
    expect(transitive[0]?.depth).toBe(1);
  });

  it("S03 finds externally exposed APIs without a gateway", () => {
    expect(service.findExternalWithoutGateway()).toEqual([]);
  });

  it("S04 derives deprecated dependencies still used by active APIs", () => {
    expect(service.findDeprecatedDependenciesUsedByActiveApis()).toEqual([]);
  });

  it("S05 provides deterministic capability candidates", () => {
    const matches = service.matchCapabilities([
      "orders",
      "shipping",
      "sms",
    ]);

    expect(
      matches.map(({ api }) => api.name),
    ).toEqual([
      "carrier-rates-api",
      "cart-api",
      "checkout-api",
      "orders-api",
      "returns-api",
      "shipping-api",
      "sms-api",
    ]);

    expect(
      matches.find(({ api }) => api.name === "shipping-api"),
    ).toEqual({
      api: expect.objectContaining({ name: "shipping-api" }),
      matchedTerms: ["shipping"],
      score: 1,
    });
  });

  it("supports exact case-insensitive lookup and unknown APIs", () => {
    expect(service.getByName(" PAYMENTS-API ")?.name).toBe("payments-api");
    expect(service.getByName("unknown-api")).toBeUndefined();
  });

  it("combines normalized filters across dimensions", () => {
    expect(
      names(service.filter({
        domains: ["identity"],
        statuses: ["production"],
        protocols: ["rest"],
        tags: ["identity"],
        external: true,
      })),
    ).toEqual(["identity-api"]);
  });
});

describe("CatalogService deprecated dependency detection", () => {
  it("reports only active direct dependents of deprecated APIs", () => {
    const base: Omit<CatalogApi, "name" | "status" | "dependencies"> = {
      domain: "Test",
      tags: [],
      endpoints: 1,
      onboardedDate: "2026-01-01",
      owner: "team-test",
      protocol: "REST",
      gateway: "gateway",
    };

    const repository = new InMemoryCatalogRepository([
      {
        ...base,
        name: "legacy-api",
        status: "deprecated",
        dependencies: [],
      },
      {
        ...base,
        name: "active-api",
        status: "production",
        dependencies: ["legacy-api"],
      },
      {
        ...base,
        name: "retired-api",
        status: "retired",
        dependencies: ["legacy-api"],
      },
    ]);

    const service = new CatalogService(repository);

    expect(
      service.findDeprecatedDependenciesUsedByActiveApis()
        .map(({ dependency, dependents }) => ({
          dependency: dependency.name,
          dependents: names(dependents),
        })),
    ).toEqual([
      {
        dependency: "legacy-api",
        dependents: ["active-api"],
      },
    ]);
  });
});
