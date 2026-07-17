import type {
  Rubric,
  RubricRule,
} from "../domain/rubric.js";

import {
  RubricSchema,
} from "../domain/rubric.js";

import {
  readValidatedJson,
} from "./read-validated-json.js";

export interface RubricRepository {
  getRubric(): Rubric;

  findRuleById(
    id: string,
  ): RubricRule | undefined;
}

export class FileRubricRepository
implements RubricRepository {
  private readonly rulesById:
    ReadonlyMap<string, RubricRule>;

  private constructor(
    private readonly rubric: Rubric,
  ) {
    this.rulesById = new Map(
      rubric.categories.flatMap(
        (category) =>
          category.rules.map(
            (rule) =>
              [
                rule.id,
                rule,
              ] as const,
          ),
      ),
    );
  }

  static async create(
    filePath: string,
  ): Promise<FileRubricRepository> {
    return new FileRubricRepository(
      await readValidatedJson(
        filePath,
        RubricSchema,
      ),
    );
  }

  getRubric(): Rubric {
    return this.rubric;
  }

  findRuleById(
    id: string,
  ): RubricRule | undefined {
    return this.rulesById.get(
      id.trim().toUpperCase(),
    );
  }
}