import { z } from "zod";

const NonEmptyString = z.string().trim().min(1);

export const CatalogApiSchema = z.object({
  name: NonEmptyString,
  domain: NonEmptyString,
  status: NonEmptyString,
  tags: z.array(NonEmptyString),
  endpoints: z.number().int().nonnegative(),
  onboardedDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/),
  owner: NonEmptyString.nullable(),
  dependencies: z.array(NonEmptyString),
  protocol: NonEmptyString,
  gateway: NonEmptyString.nullable(),
});

export const CatalogSchema = z
  .object({
    apis: z.array(CatalogApiSchema).min(1),
  })
  .superRefine(({ apis }, context) => {
    const names = new Set<string>();

    for (const [index, api] of apis.entries()) {
      const normalized = api.name.toLowerCase();

      if (names.has(normalized)) {
        context.addIssue({
          code: "custom",
          path: ["apis", index, "name"],
          message: `Duplicate API name: ${api.name}`,
        });
      }

      names.add(normalized);
    }
  });

export type CatalogApi = z.infer<
  typeof CatalogApiSchema
>;

export type Catalog = z.infer<
  typeof CatalogSchema
>;

export interface CatalogVocabulary {
  apiNames: readonly string[];
  domains: readonly string[];
  statuses: readonly string[];
  tags: readonly string[];
  protocols: readonly string[];
  gateways: readonly string[];
  owners: readonly string[];
}

export interface CatalogFilters {
  domains?: readonly string[];
  statuses?: readonly string[];
  tags?: readonly string[];
  protocols?: readonly string[];
  gateways?: readonly string[];
  owners?: readonly string[];
  external?: boolean;
  withoutGateway?: boolean;
}

export interface DependencyImpact {
  api: CatalogApi;
  depth: number;
}

export interface DeprecatedDependencyUsage {
  dependency: CatalogApi;
  dependents: readonly CatalogApi[];
}

export interface CapabilityMatch {
  api: CatalogApi;
  matchedTerms: readonly string[];
  score: number;
}