import type {
  Catalog,
  CatalogApi,
  CatalogVocabulary,
} from "../domain/catalog.js";

import {
  CatalogSchema,
} from "../domain/catalog.js";

import {
  readValidatedJson,
} from "./read-validated-json.js";

export interface CatalogRepository {
  list(): readonly CatalogApi[];

  findByName(
    name: string,
  ): CatalogApi | undefined;

  getVocabulary(): CatalogVocabulary;
}

function uniqueSorted(
  values: Iterable<string>,
): readonly string[] {
  return [
    ...new Set(values),
  ].sort((a, b) =>
    a.localeCompare(b),
  );
}

export class FileCatalogRepository
implements CatalogRepository {
  private readonly byName:
    ReadonlyMap<string, CatalogApi>;

  private readonly vocabulary:
    CatalogVocabulary;

  private constructor(
    private readonly catalog: Catalog,
  ) {
    this.byName = new Map(
      catalog.apis.map((api) => [
        api.name.toLowerCase(),
        api,
      ]),
    );

    this.vocabulary = {
      apiNames: uniqueSorted(
        catalog.apis.map(
          (api) => api.name,
        ),
      ),

      domains: uniqueSorted(
        catalog.apis.map(
          (api) => api.domain,
        ),
      ),

      statuses: uniqueSorted(
        catalog.apis.map(
          (api) =>
            api.status.toLowerCase(),
        ),
      ),

      tags: uniqueSorted(
        catalog.apis.flatMap(
          (api) => api.tags,
        ),
      ),

      protocols: uniqueSorted(
        catalog.apis.map(
          (api) => api.protocol,
        ),
      ),

      gateways: uniqueSorted(
        catalog.apis.flatMap(
          (api) =>
            api.gateway
              ? [api.gateway]
              : [],
        ),
      ),

      owners: uniqueSorted(
        catalog.apis.flatMap(
          (api) =>
            api.owner
              ? [api.owner]
              : [],
        ),
      ),
    };
  }

  static async create(
    filePath: string,
  ): Promise<FileCatalogRepository> {
    return new FileCatalogRepository(
      await readValidatedJson(
        filePath,
        CatalogSchema,
      ),
    );
  }

  list(): readonly CatalogApi[] {
    return this.catalog.apis;
  }

  findByName(
    name: string,
  ): CatalogApi | undefined {
    return this.byName.get(
      name.trim().toLowerCase(),
    );
  }

  getVocabulary(): CatalogVocabulary {
    return this.vocabulary;
  }
}