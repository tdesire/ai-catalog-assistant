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

import {
  ApplicationError,
} from "../src/errors/application-error.js";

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
  "central error handler",
  () => {
    it(
      "returns safe details for a known application error",
      async () => {
        const app =
          await buildApp({
            logger: false,
          });

        apps.push(app);

        app.get(
          "/known-error",
          async () => {
            throw new ApplicationError({
              statusCode: 409,

              code:
                "EXAMPLE_CONFLICT",

              message:
                "The example conflicts with the current state.",

              details: {
                field:
                  "example",
              },
            });
          },
        );

        const response =
          await app.inject({
            method: "GET",
            url:
              "/known-error",
          });

        expect(
          response.statusCode,
        ).toBe(409);

        expect(
          response.json(),
        ).toEqual({
          error: {
            code:
              "EXAMPLE_CONFLICT",

            message:
              "The example conflicts with the current state.",

            details: {
              field:
                "example",
            },
          },
        });
      },
    );

    it(
      "does not expose an unknown error message",
      async () => {
        const app =
          await buildApp({
            logger: false,
          });

        apps.push(app);

        app.get(
          "/unknown-error",
          async () => {
            throw new Error(
              "Sensitive internal failure details",
            );
          },
        );

        const response =
          await app.inject({
            method: "GET",
            url:
              "/unknown-error",
          });

        expect(
          response.statusCode,
        ).toBe(500);

        expect(
          response.json(),
        ).toEqual({
          error: {
            code:
              "INTERNAL_SERVER_ERROR",

            message:
              "An unexpected error occurred.",
          },
        });

        expect(
          response.body,
        ).not.toContain(
          "Sensitive internal failure details",
        );
      },
    );
  },
);