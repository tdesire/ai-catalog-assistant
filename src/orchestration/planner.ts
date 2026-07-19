import type { PlannedQuery } from "../domain/query-plan.js";

export interface Planner {
  plan(input: string): Promise<PlannedQuery>;
}

export class ResilientPlanner implements Planner {
  constructor(
    private readonly primary: Planner | undefined,
    private readonly fallback: Planner,
  ) {}

  async plan(input: string): Promise<PlannedQuery> {
    if (!this.primary) return this.fallback.plan(input);
    try {
      return await this.primary.plan(input);
    } catch {
      return this.fallback.plan(input);
    }
  }
}