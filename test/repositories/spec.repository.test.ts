import {
  mkdtemp,
  mkdir,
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
  FileSpecRepository,
  SpecParseError,
} from "../../src/repositories/spec.repository.js";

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

async function createDirectory():
  Promise<string> {
  const directory =
    await mkdtemp(
      join(
        tmpdir(),
        "spec-repository-",
      ),
    );

  temporaryDirectories.push(
    directory,
  );

  await mkdir(
    directory,
    {
      recursive: true,
    },
  );

  return directory;
}

const validSpec = [
  "openapi: 3.0.3",
  "info:",
  "  title: Test API",
  "  version: 1.0.0",
  "paths: {}",
  "",
].join("\n");

describe(
  "FileSpecRepository",
  () => {
    it(
      "discovers YAML specs and loads them lazily",
      async () => {
        const directory =
          await createDirectory();

        await writeFile(
          join(
            directory,
            "payments-api.yaml",
          ),
          validSpec,
        );

        await writeFile(
          join(
            directory,
            "ignore.txt",
          ),
          "not a spec",
        );

        const repository =
          await FileSpecRepository
            .create(directory);

        expect(
          repository
            .listAvailableApiNames(),
        ).toEqual([
          "payments-api",
        ]);

        expect(
          repository.hasSpec(
            "PAYMENTS-API",
          ),
        ).toBe(true);

        expect(
          (
            await repository
              .loadSpec(
                "payments-api",
              )
          )?.info.title,
        ).toBe("Test API");
      },
    );

    it(
      "returns undefined for a missing spec",
      async () => {
        const repository =
          await FileSpecRepository
            .create(
              await createDirectory(),
            );

        await expect(
          repository.loadSpec(
            "missing-api",
          ),
        ).resolves
          .toBeUndefined();
      },
    );

    it(
      "throws a controlled error for malformed YAML",
      async () => {
        const directory =
          await createDirectory();

        await writeFile(
          join(
            directory,
            "broken-api.yaml",
          ),
          "openapi: [",
        );

        const repository =
          await FileSpecRepository
            .create(directory);

        await expect(
          repository.loadSpec(
            "broken-api",
          ),
        ).rejects
          .toBeInstanceOf(
            SpecParseError,
          );
      },
    );
  },
);