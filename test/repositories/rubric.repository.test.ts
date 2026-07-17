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
  DataFileError,
} from "../../src/repositories/read-validated-json.js";

import {
  FileRubricRepository,
} from "../../src/repositories/rubric.repository.js";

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
  contents: string,
): Promise<string> {
  const directory =
    await mkdtemp(
      join(
        tmpdir(),
        "rubric-repository-",
      ),
    );

  temporaryDirectories.push(
    directory,
  );

  const filePath = join(
    directory,
    "rubric.json",
  );

  await writeFile(
    filePath,
    contents,
  );

  return filePath;
}

const validRubric = {
  version: "1.0",

  description:
    "Test rubric",

  categories: [
    {
      id:
        "documentation",

      name:
        "Documentation",

      rules: [
        {
          id: "DOC-01",

          title:
            "Operations are documented",

          severity:
            "medium",

          description:
            "Every operation is documented.",

          example:
            "A missing summary fails.",
        },
      ],
    },
  ],
};

describe(
  "FileRubricRepository",
  () => {
    it(
      "eagerly loads valid rubric data",
      async () => {
        const repository =
          await FileRubricRepository
            .create(
              await temporaryFile(
                JSON.stringify(
                  validRubric,
                ),
              ),
            );

        expect(
          repository
            .getRubric()
            .categories,
        ).toHaveLength(1);

        expect(
          repository
            .findRuleById(
              "doc-01",
            )
            ?.severity,
        ).toBe("medium");
      },
    );

    it(
      "rejects invalid rubric data",
      async () => {
        await expect(
          FileRubricRepository
            .create(
              await temporaryFile(
                JSON.stringify({
                  version: "1.0",
                }),
              ),
            ),
        ).rejects
          .toBeInstanceOf(
            DataFileError,
          );
      },
    );
  },
);