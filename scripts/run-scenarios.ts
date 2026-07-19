import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { buildApp } from "../src/app.js";
import type { QueryPlan } from "../src/domain/query-plan.js";
import type { AssistantResult } from "../src/domain/result.js";

interface Scenario {
  id: string;
  type: "qa" | "assess" | "ambiguous";
  prompt: string;
}

interface ScenarioFile {
  version: string;
  scenarios: Scenario[];
}

interface ScenarioRun {
  id: string;
  type: Scenario["type"];
  prompt: string;
  mode: "fixture" | "live";
  passed: boolean;
  assessment: string;
  result: AssistantResult;
}

const fixturePlans: Readonly<Record<string, QueryPlan>> = {
  S01: { kind: "catalog_filter", domains: ["Payments"], statuses: ["production"] },
  S02: { kind: "dependency_query", apiName: "ledger-api", direction: "dependents", transitive: true },
  S03: { kind: "external_without_gateway" },
  S04: { kind: "deprecated_dependencies" },
  S05: { kind: "capability_match", terms: ["orders", "shipping", "sms"] },
  S06: { kind: "assess_spec", apiName: "inventory-api" },
  S07: { kind: "assess_spec", apiName: "shipping-api", category: "security" },
  S08: { kind: "rank_specs" },
  S09: {
    kind: "clarification",
    reason: "ambiguous",
    question: "There is no exact billing-api in the catalog. Which billing-related API should I assess?",
  },
  S10: {
    kind: "clarification",
    reason: "unknown_entity",
    question: "There is no search service specification or checkout endpoint in the available data. Which exact API did you mean?",
  },
};

function evidenceApiNames(result: AssistantResult): string[] {
  return result.evidence.flatMap((item) => {
    if (item.type === "api") return [item.api.name];
    if (item.type === "dependency") return [item.impact.api.name];
    if (item.type === "capability_match") return [item.match.api.name];
    return [];
  });
}

function selfAssess(id: string, result: AssistantResult): { passed: boolean; assessment: string } {
  const names = evidenceApiNames(result);
  const has = (...expected: string[]) => expected.every((name) => names.includes(name));

  switch (id) {
    case "S01":
      return { passed: result.outcome === "answer" && has("payments-api"), assessment: "Expected production-ready APIs in the Payments domain." };
    case "S02":
      return { passed: result.outcome === "answer" && result.plan.kind === "dependency_query" && result.evidence.length > 0, assessment: "Expected direct and transitive dependents of ledger-api." };
    case "S03":
      return { passed: result.outcome === "answer" && result.plan.kind === "external_without_gateway", assessment: "Expected a deterministic answer, including a valid empty result." };
    case "S04":
      return { passed: result.outcome === "answer" && result.plan.kind === "deprecated_dependencies", assessment: "Expected deprecated dependencies with active consumers." };
    case "S05":
      return { passed: result.outcome === "answer" && has("orders-api", "shipping-api", "sms-api"), assessment: "Expected APIs covering orders, shipping, and SMS notifications." };
    case "S06":
      return { passed: result.outcome === "answer" && result.answer.includes("Remediation:"), assessment: "Expected inventory findings with concrete remediation." };
    case "S07":
      return { passed: result.outcome === "answer" && result.answer.includes("SEC-") && result.answer.includes("Remediation:"), assessment: "Expected security-specific findings and fixes for shipping-api." };
    case "S08":
      return { passed: result.outcome === "answer" && result.evidence.length === 10, assessment: "Expected all ten specifications in deterministic quality order." };
    case "S09":
      return { passed: result.outcome === "clarification" && result.plan.reason === "ambiguous", assessment: "Expected clarification rather than guessing a billing API." };
    case "S10":
      return { passed: result.outcome === "clarification", assessment: "Expected an explicit clarification because the requested service and endpoint are unavailable." };
    default:
      return { passed: false, assessment: "Unknown scenario." };
  }
}

function formatReadable(runs: readonly ScenarioRun[]): string {
  const passed = runs.filter((run) => run.passed).length;
  const lines = [`Scenario evaluation: ${passed}/${runs.length} passed`, ""];
  for (const run of runs) {
    lines.push(`${run.passed ? "PASS" : "FAIL"} ${run.id} [${run.type}]`);
    lines.push(`Prompt: ${run.prompt}`);
    lines.push(`Planner: ${run.result.planner.source}`);
    lines.push(`Answer: ${run.result.answer}`);
    lines.push(`Self-assessment: ${run.assessment}`);
    lines.push("");
  }
  return lines.join("\n");
}

const args = new Set(process.argv.slice(2));
const live = args.has("--live");
const json = args.has("--json");
const scenarioFile = JSON.parse(
  await readFile(resolve(process.cwd(), "data/scenarios.json"), "utf8"),
) as ScenarioFile;

const app = await buildApp({ logger: false });
try {
  const runs: ScenarioRun[] = [];
  for (const scenario of scenarioFile.scenarios) {
    if (!live) {
      const plan = fixturePlans[scenario.id];
      if (!plan) throw new Error(`No fixture plan exists for ${scenario.id}.`);
      app.services.planner.plan = async () => ({ plan, source: "fallback" });
    }

    const result = await app.services.assistant.query(scenario.prompt);
    const assessment = selfAssess(scenario.id, result);
    runs.push({ ...scenario, mode: live ? "live" : "fixture", ...assessment, result });
  }

  const summary = {
    mode: live ? "live" : "fixture",
    version: scenarioFile.version,
    passed: runs.filter((run) => run.passed).length,
    total: runs.length,
    runs,
  };

  process.stdout.write(json ? `${JSON.stringify(summary, null, 2)}\n` : `${formatReadable(runs)}\n`);
  if (summary.passed !== summary.total) process.exitCode = 1;
} finally {
  await app.close();
}