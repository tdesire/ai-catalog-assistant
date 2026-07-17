import { readFile } from "node:fs/promises";
import type { ZodType } from "zod";

export class DataFileError extends Error {
  constructor(
    message: string,
    options?: {
      cause?: unknown;
    },
  ) {
    super(message, options);
    this.name = "DataFileError";
  }
}

export async function readValidatedJson<T>(
  filePath: string,
  schema: ZodType<T>,
): Promise<T> {
  let source: string;

  try {
    source = await readFile(
      filePath,
      "utf8",
    );
  } catch (error) {
    throw new DataFileError(
      `Unable to read required data file: ${filePath}`,
      {
        cause: error,
      },
    );
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(source);
  } catch (error) {
    throw new DataFileError(
      `Invalid JSON in required data file: ${filePath}`,
      {
        cause: error,
      },
    );
  }

  try {
    return schema.parse(parsed);
  } catch (error) {
    throw new DataFileError(
      `Invalid data shape in required data file: ${filePath}`,
      {
        cause: error,
      },
    );
  }
}