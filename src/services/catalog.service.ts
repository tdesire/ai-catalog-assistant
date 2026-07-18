import type {
  CapabilityMatch,
  CatalogApi,
  CatalogFilters,
  DeprecatedDependencyUsage,
  DependencyImpact,
} from "../domain/catalog.js";
import { DependencyGraph } from "../domain/catalog/dependency-graph.js";
import type { CatalogRepository } from "../repositories/catalog.repository.js";

const INACTIVE_STATUSES = new Set(["deprecated", "retired"]);

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function normalizedSet(
  values: readonly string[] | undefined,
): ReadonlySet<string> | undefined {
  if (!values || values.length === 0) {
    return undefined;
  }

  return new Set(values.map(normalize));
}

function compareApis(left: CatalogApi, right: CatalogApi): number {
  return left.name.localeCompare(right.name);
}

function matchesOne(
  actual: string | null,
  expected: ReadonlySet<string> | undefined,
): boolean {
  return !expected
    || (actual !== null && expected.has(normalize(actual)));
}

function searchableTokens(api: CatalogApi): ReadonlySet<string> {
  const values = [api.name, api.domain, ...api.tags];
  const tokens = values.flatMap((value) => [
    normalize(value),
    ...normalize(value).split(/[^a-z0-9]+/).filter(Boolean),
  ]);

  return new Set(tokens);
}

export class CatalogService {
  private readonly graph: DependencyGraph;

  constructor(
    private readonly repository: CatalogRepository,
  ) {
    this.graph = new DependencyGraph(repository.list());
  }

  getByName(name: string): CatalogApi | undefined {
    return this.repository.findByName(name);
  }

  filter(filters: CatalogFilters = {}): readonly CatalogApi[] {
    const domains = normalizedSet(filters.domains);
    const statuses = normalizedSet(filters.statuses);
    const tags = normalizedSet(filters.tags);
    const protocols = normalizedSet(filters.protocols);
    const gateways = normalizedSet(filters.gateways);
    const owners = normalizedSet(filters.owners);

    return this.repository
      .list()
      .filter((api) => {
        const normalizedTags = new Set(api.tags.map(normalize));

        return matchesOne(api.domain, domains)
          && matchesOne(api.status, statuses)
          && (!tags || [...tags].every((tag) => normalizedTags.has(tag)))
          && matchesOne(api.protocol, protocols)
          && matchesOne(api.gateway, gateways)
          && matchesOne(api.owner, owners)
          && (filters.external === undefined
            || normalizedTags.has("external") === filters.external)
          && (filters.withoutGateway === undefined
            || (api.gateway === null) === filters.withoutGateway);
      })
      .sort(compareApis);
  }

  getDependencies(
    apiName: string,
    transitive = false,
  ): readonly DependencyImpact[] {
    return this.graph.dependenciesOf(apiName, transitive);
  }

  getDependents(
    apiName: string,
    transitive = false,
  ): readonly DependencyImpact[] {
    return this.graph.dependentsOf(apiName, transitive);
  }

  findExternalWithoutGateway(): readonly CatalogApi[] {
    return this.filter({
      external: true,
      withoutGateway: true,
    });
  }

  findDeprecatedDependenciesUsedByActiveApis():
    readonly DeprecatedDependencyUsage[] {
    const deprecated = this.filter({ statuses: ["deprecated"] });

    return deprecated
      .map((dependency) => ({
        dependency,
        dependents: this.getDependents(dependency.name)
          .map(({ api }) => api)
          .filter((api) =>
            !INACTIVE_STATUSES.has(normalize(api.status))
          )
          .sort(compareApis),
      }))
      .filter(({ dependents }) => dependents.length > 0)
      .sort((left, right) =>
        compareApis(left.dependency, right.dependency)
      );
  }

  matchCapabilities(
    terms: readonly string[],
  ): readonly CapabilityMatch[] {
    const normalizedTerms = [
      ...new Set(terms.map(normalize).filter(Boolean)),
    ].sort();

    return this.repository
      .list()
      .map((api): CapabilityMatch => {
        const tokens = searchableTokens(api);
        const matchedTerms = normalizedTerms.filter((term) =>
          tokens.has(term)
        );

        return {
          api,
          matchedTerms,
          score: matchedTerms.length,
        };
      })
      .filter(({ score }) => score > 0)
      .sort((left, right) =>
        right.score - left.score
        || compareApis(left.api, right.api)
      );
  }
}