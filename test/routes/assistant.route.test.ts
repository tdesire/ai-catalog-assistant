import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";

const apps: FastifyInstance[] = [];
afterEach(async () => Promise.all(apps.splice(0).map((app) => app.close())));

async function app(): Promise<FastifyInstance> {
  const instance = await buildApp({ logger: false });
  apps.push(instance);
  return instance;
}

describe("POST /api/assistant/query", () => {
  it("validates the request body", async () => {
    const response = await (await app()).inject({ method: "POST", url: "/api/assistant/query", payload: { query: "" } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ error: { code: "INVALID_ASSISTANT_QUERY" } });
  });

  it("returns clarification and fallback planner metadata", async () => {
    const response = await (await app()).inject({ method: "POST", url: "/api/assistant/query", payload: { query: "do something vague" } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ outcome: "clarification", planner: { source: "fallback" } });
  });

  it("returns a deterministic no-result answer", async () => {
    const instance = await app();
    instance.services.planner.plan = async () => ({ plan: { kind: "external_without_gateway" }, source: "fallback" });
    const response = await instance.inject({ method: "POST", url: "/api/assistant/query", payload: { query: "external" } });
    expect(response.statusCode).toBe(200);
    expect(response.json().answer).toContain("No APIs matched");
  });

  it("uses the centralized handler for internal failures", async () => {
    const instance = await app();
    instance.services.assistant.query = async () => { throw new Error("private failure"); };
    const response = await instance.inject({ method: "POST", url: "/api/assistant/query", payload: { query: "rank all specs" } });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ error: { code: "INTERNAL_SERVER_ERROR", message: "An unexpected error occurred." } });
    expect(response.body).not.toContain("private failure");
  });
});