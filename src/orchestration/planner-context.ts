import type { CatalogRepository } from "../repositories/catalog.repository.js";
import type { SpecRepository } from "../repositories/spec.repository.js";

export interface PlannerContext {
  apiNames: readonly string[];
  domains: readonly string[];
  statuses: readonly string[];
  tags: readonly string[];
  protocols: readonly string[];
  gateways: readonly string[];
  owners: readonly string[];
  specApiNames: readonly string[];
}

export function createPlannerContext(
  catalog: CatalogRepository,
  specs: SpecRepository,
): PlannerContext {
  return {
    ...catalog.getVocabulary(),
    specApiNames: specs.listAvailableApiNames(),
  };
}