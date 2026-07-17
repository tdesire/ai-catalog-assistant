import {
  readdir,
  readFile,
} from "node:fs/promises";

import {
  extname,
  parse as parsePath,
  resolve,
} from "node:path";

import {
  parse,
} from "yaml";

import {
  OpenApiDocumentSchema,
  type OpenApiDocument,
} from "../domain/openapi/types.js";

export interface SpecRepository {
  listAvailableApiNames():
    readonly string[];

  hasSpec(
    apiName: string,
  ): boolean;

  loadSpec(
    apiName: string,
  ): Promise<
    OpenApiDocument | undefined
  >;
}

export class SpecParseError extends Error {
  constructor(
    apiName: string,
    options?: {
      cause?: unknown;
    },
  ) {
    super(
      `Unable to parse OpenAPI spec for ${apiName}`,
      options,
    );

    this.name = "SpecParseError";
  }
}

export class FileSpecRepository
implements SpecRepository {
  private readonly cache =
    new Map<
      string,
      OpenApiDocument
    >();

  private constructor(
    private readonly filesByApiName:
      ReadonlyMap<string, string>,
  ) {}

  static async create(
    directoryPath: string,
  ): Promise<FileSpecRepository> {
    const entries = await readdir(
      directoryPath,
      {
        withFileTypes: true,
      },
    );

    const files = entries
      .filter(
        (entry) =>
          entry.isFile()
          && [
            ".yaml",
            ".yml",
          ].includes(
            extname(
              entry.name,
            ).toLowerCase(),
          ),
      )
      .map(
        (entry) =>
          [
            parsePath(
              entry.name,
            ).name.toLowerCase(),

            resolve(
              directoryPath,
              entry.name,
            ),
          ] as const,
      );

    return new FileSpecRepository(
      new Map(files),
    );
  }

  listAvailableApiNames():
    readonly string[] {
    return [
      ...this.filesByApiName.keys(),
    ].sort((a, b) =>
      a.localeCompare(b),
    );
  }

  hasSpec(
    apiName: string,
  ): boolean {
    return this.filesByApiName.has(
      apiName.trim().toLowerCase(),
    );
  }

  async loadSpec(
    apiName: string,
  ): Promise<
    OpenApiDocument | undefined
  > {
    const normalized = apiName
      .trim()
      .toLowerCase();

    const cached =
      this.cache.get(normalized);

    if (cached) {
      return cached;
    }

    const filePath =
      this.filesByApiName.get(
        normalized,
      );

    if (!filePath) {
      return undefined;
    }

    try {
      const source = await readFile(
        filePath,
        "utf8",
      );

      const parsed = parse(source);

      const document =
        OpenApiDocumentSchema.parse(
          parsed,
        );

      this.cache.set(
        normalized,
        document,
      );

      return document;
    } catch (error) {
      throw new SpecParseError(
        normalized,
        {
          cause: error,
        },
      );
    }
  }
}