import {
  describe,
  expect,
  it,
} from "vitest";

import {
  buildApp,
} from "../src/app.js";

describe("buildApp", () => {
  it(
    "fails before startup when required data files are invalid",
    async () => {
      await expect(
        buildApp({
          logger: false,

          dataPaths: {
            catalogFile:
              "/definitely-missing/catalog.json",

            rubricFile:
              "/definitely-missing/rubric.json",

            specsDirectory:
              "/definitely-missing/specs",
          },
        }),
      ).rejects.toThrow();
    },
  );
});