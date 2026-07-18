import type {
  CatalogApi,
  DependencyImpact,
} from "../catalog.js";

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function compareNames(
  left: CatalogApi,
  right: CatalogApi,
): number {
  return left.name.localeCompare(right.name);
}

export class DependencyGraph {
  private readonly byName: ReadonlyMap<string, CatalogApi>;
  private readonly reverseDependencies: ReadonlyMap<
    string,
    readonly CatalogApi[]
  >;

  constructor(apis: readonly CatalogApi[]) {
    this.byName = new Map(
      apis.map((api) => [normalize(api.name), api]),
    );

    const reverse = new Map<string, CatalogApi[]>();

    for (const api of apis) {
      for (const dependency of api.dependencies) {
        const key = normalize(dependency);
        const dependents = reverse.get(key) ?? [];
        dependents.push(api);
        reverse.set(key, dependents);
      }
    }

    this.reverseDependencies = new Map(
      [...reverse.entries()].map(([name, dependents]) => [
        name,
        [...dependents].sort(compareNames),
      ]),
    );
  }

  dependenciesOf(
    apiName: string,
    transitive = false,
  ): readonly DependencyImpact[] {
    const root = this.byName.get(normalize(apiName));

    if (!root) {
      return [];
    }

    return this.traverse(
      root.dependencies
        .map((name) => this.byName.get(normalize(name)))
        .filter((api): api is CatalogApi => api !== undefined),
      (api) => api.dependencies
        .map((name) => this.byName.get(normalize(name)))
        .filter((dependency): dependency is CatalogApi =>
          dependency !== undefined
        ),
      transitive,
      root.name,
    );
  }

  dependentsOf(
    apiName: string,
    transitive = false,
  ): readonly DependencyImpact[] {
    const normalizedName = normalize(apiName);

    if (!this.byName.has(normalizedName)) {
      return [];
    }

    return this.traverse(
      this.reverseDependencies.get(normalizedName) ?? [],
      (api) =>
        this.reverseDependencies.get(normalize(api.name)) ?? [],
      transitive,
      apiName,
    );
  }

  private traverse(
    initial: readonly CatalogApi[],
    next: (api: CatalogApi) => readonly CatalogApi[],
    transitive: boolean,
    rootName: string,
  ): readonly DependencyImpact[] {
    const root = normalize(rootName);
    const visited = new Set<string>([root]);
    const queue = initial
      .map((api) => ({ api, depth: 1 }))
      .sort((left, right) => compareNames(left.api, right.api));
    const results: DependencyImpact[] = [];

    while (queue.length > 0) {
      const current = queue.shift();

      if (!current) {
        break;
      }

      const key = normalize(current.api.name);

      if (visited.has(key)) {
        continue;
      }

      visited.add(key);
      results.push(current);

      if (!transitive) {
        continue;
      }

      const following = next(current.api)
        .filter((api) => !visited.has(normalize(api.name)))
        .map((api) => ({
          api,
          depth: current.depth + 1,
        }))
        .sort((left, right) => compareNames(left.api, right.api));

      queue.push(...following);
    }

    return results.sort((left, right) =>
      left.depth - right.depth
      || compareNames(left.api, right.api)
    );
  }
}