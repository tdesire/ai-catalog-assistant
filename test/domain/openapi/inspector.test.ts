import { describe, expect, it } from "vitest";
import { OpenApiInspector } from "../../../src/domain/openapi/inspector.js";
import type { OpenApiDocument } from "../../../src/domain/openapi/types.js";

const document: OpenApiDocument = {
  openapi: "3.0.3",
  info: { title: "Test", version: "1.0.0" },
  paths: {
    "/items/{itemId}": {
      parameters: [{ $ref: "#/components/parameters/ItemId" }],
      get: {
        operationId: "getItem",
        summary: "Get item",
        description: "Returns one item.",
        responses: { "200": { description: "OK" } },
      },
      parametersIgnoredAsOperation: {},
    },
  },
  components: {
    parameters: {
      ItemId: {
        name: "itemId",
        in: "path",
        required: true,
        description: "Item identifier.",
        schema: { type: "string" },
      },
    },
  },
};

describe("OpenApiInspector", () => {
  it("normalizes HTTP operations and inherited parameters", () => {
    const operations = new OpenApiInspector(document).getOperations();
    expect(operations).toHaveLength(1);
    expect(operations[0]).toMatchObject({
      method: "get",
      path: "/items/{itemId}",
      operationId: "getItem",
      location: "GET /items/{itemId}",
    });
    expect(operations[0]?.parameters[0]?.name).toBe("itemId");
  });

  it("resolves escaped local JSON Pointer references", () => {
    const inspector = new OpenApiInspector({
      ...document,
      components: { schemas: { "a/b": { type: "string" } } },
    });
    expect(inspector.resolveLocalReference("#/components/schemas/a~1b"))
      .toEqual({ type: "string" });
  });
});