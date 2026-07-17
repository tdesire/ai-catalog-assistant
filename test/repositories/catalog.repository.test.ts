import {
  mkdtemp,
  rm,
  writeFile,
} from "node:fs/promises";

import {
  tmpdir,
} from "node:os";

import {
  join,
} from "node:path";

import {
  afterEach,
  describe,
  expect,
  it,
} from "vitest";

import {
  FileCatalogRepository,
} from "../../src/repositories/catalog.repository.js";

import {
  DataFileError,
} from "../../src/repositories/read-validated-json.js";

const temporaryDirectories:
  string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) =>
        rm(directory, {
          recursive: true,
          force: true,
        }),
      ),
  );
});

async function temporaryFile(
  name: string,
  contents: string,
): Promise<string> {
  const directory =
    await mkdtemp(
      join(
        tmpdir(),
        "catalog-repository-",
      ),
    );

  temporaryDirectories.push(
    directory,
  );

  const filePath = join(
    directory,
    name,
  );

  await writeFile(
    filePath,
    contents,
  );

  return filePath;
}

const validCatalog = {
  apis: [
    {
      name: "payments-api",
      domain: "Payments",
      status: "Production",

      tags: [
        "payments",
        "external",
      ],

      endpoints: 3,

      onboardedDate:
        "2024-01-01",

      owner: "team-payments",

      dependencies: [],

      protocol: "REST",

      gateway: "kong-prod",
    },
  ],
};

describe(
  "FileCatalogRepository",
  () => {
    it(
      "eagerly loads valid catalog data and exposes planner vocabulary",
      async () => {
        const filePath =
          await temporaryFile(
            "catalog.json",
            JSON.stringify(
              validCatalog,
            ),
          );

        const repository =
          await FileCatalogRepository
            .create(filePath);

        expect(
          repository.list(),
        ).toHaveLength(1);

        expect(
          repository
            .findByName(
              "PAYMENTS-API",
            )
            ?.domain,
        ).toBe("Payments");

        expect(
          repository.getVocabulary(),
        ).toEqual({
          apiNames: [
            "payments-api",
          ],

          domains: [
            "Payments",
          ],

          statuses: [
            "production",
          ],

          tags: [
            "external",
            "payments",
          ],

          protocols: [
            "REST",
          ],

          gateways: [
            "kong-prod",
          ],

          owners: [
            "team-payments",
          ],
        });
      },
    );

    it(
      "rejects an invalid required catalog file",
      async () => {
        const filePath =
          await temporaryFile(
            "catalog.json",

            JSON.stringify({
              apis: [
                {
                  name:
                    "incomplete",
                },
              ],
            }),
          );

        await expect(
          FileCatalogRepository
            .create(filePath),
        ).rejects
          .toBeInstanceOf(
            DataFileError,
          );
      },
    );
  },
);