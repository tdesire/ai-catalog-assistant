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
      OPENAI_MODEL: "gpt-4.1-mini",
      OPENAI_TIMEOUT_MS: 5000,
    });
  });

  it("coerces valid numeric environment strings", () => {
    expect(
      parseEnvironment({
        PORT: "4100",
        OPENAI_TIMEOUT_MS: "2500",
      }),
    ).toMatchObject({
      PORT: 4100,
      OPENAI_TIMEOUT_MS: 2500,
    });
  });

  it("rejects invalid configuration", () => {
    expect(() =>
      parseEnvironment({
        PORT: "70000",
      }),
    ).toThrow(ZodError);
  });
});