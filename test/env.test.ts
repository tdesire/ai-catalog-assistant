import {
  describe,
  expect,
  it,
} from "vitest";
import { ZodError } from "zod";

import { parseEnvironment } from "../src/config/env.js";

describe("parseEnvironment", () => {
  it("applies safe local defaults", () => {
    expect(parseEnvironment({})).toEqual({
      NODE_ENV: "development",
      HOST: "0.0.0.0",
      PORT: 3000,
      LOG_LEVEL: "info",
    });
  });

  it("coerces a valid port from an environment string", () => {
    expect(
      parseEnvironment({
        PORT: "4100",
      }).PORT,
    ).toBe(4100);
  });

  it("rejects invalid configuration", () => {
    expect(() =>
      parseEnvironment({
        PORT: "70000",
      }),
    ).toThrow(ZodError);
  });
});