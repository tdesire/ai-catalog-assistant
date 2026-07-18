import {
  describe,
  expect,
  it,
} from "vitest";

import type { CatalogApi } from "../../../src/domain/catalog.js";
import { DependencyGraph } from "../../../src/domain/catalog/dependency-graph.js";

function api(
  name: string,
  dependencies: readonly string[],
): CatalogApi {
  return {
    name,
    domain: "Test",
    status: "production",
    tags: [],
    endpoints: 1,
    onboardedDate: "2026-01-01",
    owner: "team-test",
    dependencies: [...dependencies],
    protocol: "REST",
    gateway: "test-gateway",
  };
}

describe("DependencyGraph", () => {
  it("returns direct and transitive dependencies in stable depth order", () => {
    const graph = new DependencyGraph([
      api("orders-api", ["payments-api", "inventory-api"]),
      api("payments-api", ["ledger-api"]),
      api("inventory-api", ["warehouse-api"]),
      api("ledger-api", []),
      api("warehouse-api", []),
    ]);

    expect(
      graph.dependenciesOf("orders-api"),
    ).toEqual([
      expect.objectContaining({
        api: expect.objectContaining({ name: "inventory-api" }),
        depth: 1,
      }),
      expect.objectContaining({
        api: expect.objectContaining({ name: "payments-api" }),
        depth: 1,
      }),
    ]);

    expect(
      graph.dependenciesOf("orders-api", true).map(({ api, depth }) => ({
        name: api.name,
        depth,
      })),
    ).toEqual([
      { name: "inventory-api", depth: 1 },
      { name: "payments-api", depth: 1 },
      { name: "ledger-api", depth: 2 },
      { name: "warehouse-api", depth: 2 },
    ]);
  });

  it("returns reverse impact without looping through cycles", () => {
    const graph = new DependencyGraph([
      api("a-api", ["b-api"]),
      api("b-api", ["c-api"]),
      api("c-api", ["a-api"]),
      api("consumer-api", ["a-api"]),
    ]);

    expect(
      graph.dependentsOf("a-api", true).map(({ api, depth }) => ({
        name: api.name,
        depth,
      })),
    ).toEqual([
      { name: "c-api", depth: 1 },
      { name: "consumer-api", depth: 1 },
      { name: "b-api", depth: 2 },
    ]);
  });

  it("returns an empty result for an unknown API", () => {
    const graph = new DependencyGraph([
      api("known-api", []),
    ]);

    expect(graph.dependenciesOf("missing-api", true)).toEqual([]);
    expect(graph.dependentsOf("missing-api", true)).toEqual([]);
  });
});