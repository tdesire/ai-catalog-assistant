import type {
  FastifyInstance,
} from "fastify";

import {
  afterEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  buildApp,
} from "../src/app.js";

const apps:
  FastifyInstance[] = [];

afterEach(async () => {
  await Promise.all(
    apps
      .splice(0)
      .map((app) =>
        app.close(),
      ),
  );
});

describe(
  "GET /health",
  () => {
    it(
      "reports that the process is responsive",
      async () => {
        const app =
          await buildApp({
            logger: false,
          });

        apps.push(app);

        const response =
          await app.inject({
            method: "GET",
            url: "/health",
          });

        expect(
          response.statusCode,
        ).toBe(200);

        expect(
          response.json(),
        ).toEqual({
          status: "ok",
        });
      },
    );
  },
);