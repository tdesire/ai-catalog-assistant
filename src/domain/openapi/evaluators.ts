import type { Rubric, RubricRule } from "../rubric.js";
import { OpenApiInspector, getNonEmptyString, isOpenApiObject } from "./inspector.js";
import { SeverityWeights, type RuleEvaluation } from "./scoring.js";
import type { NormalizedOperation, OpenApiDocument, OpenApiObject } from "./types.js";

interface Failure {
  finding: string;
  remediation: string;
}

type RuleEvaluator = (inspector: OpenApiInspector) => readonly Failure[];

const mutatingMethods = new Set(["post", "put", "patch", "delete"]);
const pathVerbs = /^(get|create|update|delete|send|cancel|adjust|list)(?:[A-Z_].*)?$/;
const camelCase = /^[a-z][A-Za-z0-9]*$/;
const sensitiveKey = /(authorization|api[-_]?key|token|secret|password|ssn|social[-_]?security)/i;
const sensitiveValue = /(?:bearer\s+[A-Za-z0-9._-]{12,}|sk[_-][A-Za-z0-9]{12,}|AKIA[A-Z0-9]{12,}|\b\d{3}-\d{2}-\d{4}\b)/i;

function hasExample(value: unknown, inspector: OpenApiInspector, seen = new Set<unknown>()): boolean {
  const resolved = inspector.dereference(value);
  if (seen.has(resolved)) return false;
  seen.add(resolved);

  if (Array.isArray(resolved)) return resolved.some((item) => hasExample(item, inspector, seen));
  if (!isOpenApiObject(resolved)) return false;

  if ("example" in resolved || "examples" in resolved) return true;
  return Object.values(resolved).some((item) => hasExample(item, inspector, seen));
}

function responseHasBody(response: unknown, inspector: OpenApiInspector): boolean {
  const resolved = inspector.dereference(response);
  return isOpenApiObject(resolved) && isOpenApiObject(resolved.content)
    && Object.keys(resolved.content).length > 0;
}

function responseHasTypedSchema(response: unknown, inspector: OpenApiInspector): boolean {
  const resolved = inspector.dereference(response);
  if (!isOpenApiObject(resolved) || !isOpenApiObject(resolved.content)) return false;

  return Object.values(resolved.content).every((mediaType) => {
    if (!isOpenApiObject(mediaType) || !("schema" in mediaType)) return false;
    const schema = inspector.dereference(mediaType.schema);
    if (!isOpenApiObject(schema)) return false;
    return !(schema.type === "object" && Object.keys(schema).every((key) => ["type", "description"].includes(key)));
  });
}

function operationLabel(operation: NormalizedOperation): string {
  return operation.location;
}

const evaluators: Readonly<Record<string, RuleEvaluator>> = {
  "DOC-01": (inspector) => inspector.getOperations().flatMap((operation) => {
    const missing = [!operation.summary && "summary", !operation.description && "description"].filter(Boolean);
    return missing.length === 0 ? [] : [{
      finding: `${operationLabel(operation)} is missing ${missing.join(" and ")}.`,
      remediation: `Add a concise summary and behavioral description to ${operationLabel(operation)}.`,
    }];
  }),

  "DOC-02": (inspector) => {
    const failures: Failure[] = [];
    for (const operation of inspector.getOperations()) {
      for (const parameter of operation.parameters) {
        if (!getNonEmptyString(parameter.description)) {
          failures.push({
            finding: `${operationLabel(operation)} parameter ${String(parameter.name ?? "<unnamed>")} has no description.`,
            remediation: `Describe the purpose, format, and constraints of parameter ${String(parameter.name ?? "<unnamed>")} on ${operationLabel(operation)}.`,
          });
        }
      }
    }

    const components = inspector.getDocument().components;
    const schemas = isOpenApiObject(components)
      && isOpenApiObject(components.schemas)
      ? components.schemas
      : {};

    for (const [schemaName, schemaValue] of Object.entries(schemas)) {
      const schema = inspector.dereference(schemaValue);
      if (!isOpenApiObject(schema) || !isOpenApiObject(schema.properties)) continue;
      for (const [propertyName, propertyValue] of Object.entries(schema.properties)) {
        const property = inspector.dereference(propertyValue);
        if (!isOpenApiObject(property) || !getNonEmptyString(property.description)) {
          failures.push({
            finding: `Schema ${schemaName}.${propertyName} has no description.`,
            remediation: `Add a description explaining the meaning and expected format of ${schemaName}.${propertyName}.`,
          });
        }
      }
    }
    return failures;
  },

  "DOC-03": (inspector) => inspector.getOperations().flatMap((operation) => {
    const failures: Failure[] = [];
    const requestBody = inspector.dereference(operation.operation.requestBody);
    if (isOpenApiObject(requestBody) && !hasExample(requestBody, inspector)) {
      failures.push({
        finding: `${operationLabel(operation)} request body has no example.`,
        remediation: `Add an example or examples entry for the ${operationLabel(operation)} request payload.`,
      });
    }

    for (const [status, response] of Object.entries(operation.responses)) {
      if (!/^2\d\d$/.test(status) || status === "204" || !responseHasBody(response, inspector)) continue;
      if (!hasExample(response, inspector)) {
        failures.push({
          finding: `${operationLabel(operation)} ${status} response body has no example.`,
          remediation: `Add a representative example for the ${status} response from ${operationLabel(operation)}.`,
        });
      }
    }
    return failures;
  }),

  "SEC-01": (inspector) => {
    const components = inspector.getDocument().components;
    const schemes = isOpenApiObject(components) ? components.securitySchemes : undefined;
    return isOpenApiObject(schemes) && Object.keys(schemes).length > 0 ? [] : [{
      finding: "The specification defines no components.securitySchemes.",
      remediation: "Define the supported authentication mechanism under components.securitySchemes and reference it from security requirements.",
    }];
  },

  "SEC-02": (inspector) => {
    const globalSecurity = inspector.getDocument().security;
    return inspector.getOperations().flatMap((operation) => {
      const effective = operation.security ?? globalSecurity;
      if (Array.isArray(effective) && effective.length > 0) return [];
      if (Array.isArray(operation.security) && operation.security.length === 0) return [];
      return [{
        finding: `${operationLabel(operation)} is not covered by a security requirement.`,
        remediation: `Apply a global security requirement or add operation-level security to ${operationLabel(operation)}; use security: [] only when intentionally public.`,
      }];
    });
  },

  "SEC-03": (inspector) => {
    const failures: Failure[] = [];
    for (const server of inspector.getDocument().servers ?? []) {
      if (!server.url.toLowerCase().startsWith("https://")) {
        failures.push({
          finding: `Server URL ${server.url} does not use HTTPS.`,
          remediation: `Replace ${server.url} with an HTTPS endpoint or remove it from production-facing documentation.`,
        });
      }
    }

    inspector.walkObjects((object, location) => {
      for (const [key, value] of Object.entries(object)) {
        if ((sensitiveKey.test(key) && typeof value === "string" && value.trim().length > 0)
          || (typeof value === "string" && sensitiveValue.test(value))) {
          failures.push({
            finding: `Potential secret or PII appears at ${location ? `${location}.` : ""}${key}.`,
            remediation: `Replace the value at ${location ? `${location}.` : ""}${key} with an obviously synthetic placeholder.`,
          });
        }
      }
    });
    return failures;
  },

  "DES-01": (inspector) => Object.keys(inspector.getDocument().paths).flatMap((path) => {
    const failures: Failure[] = [];
    const literalSegments = path.split("/").filter((segment) => segment && !segment.startsWith("{"));
    if (literalSegments.some((segment) => segment !== segment.toLowerCase() || segment.includes("_"))
      || (path.length > 1 && path.endsWith("/"))) {
      failures.push({
        finding: `Path ${path} does not use lowercase hyphenated naming without a trailing slash.`,
        remediation: `Rename ${path} using lowercase, hyphen-separated resource segments and no trailing slash.`,
      });
    }
    for (const segment of literalSegments) {
      if (pathVerbs.test(segment)) {
        failures.push({
          finding: `Path ${path} contains verb-like segment ${segment}.`,
          remediation: `Model ${path} as a noun resource and express the action through the HTTP method.`,
        });
      }
    }
    return failures;
  }),

  "DES-02": (inspector) => {
    const failures: Failure[] = [];
    const components = inspector.getDocument().components;
    const schemas = isOpenApiObject(components)
      && isOpenApiObject(components.schemas)
      ? components.schemas
      : {};
    for (const [schemaName, schemaValue] of Object.entries(schemas)) {
      const schema = inspector.dereference(schemaValue);
      if (!isOpenApiObject(schema) || !isOpenApiObject(schema.properties)) continue;
      for (const propertyName of Object.keys(schema.properties)) {
        if (!camelCase.test(propertyName)) {
          failures.push({
            finding: `Schema property ${schemaName}.${propertyName} is not camelCase.`,
            remediation: `Rename ${schemaName}.${propertyName} to camelCase and update all references and examples.`,
          });
        }
      }
    }
    return failures;
  },

  "DES-03": (inspector) => {
    const failures: Failure[] = [];
    const seen = new Map<string, string>();
    for (const operation of inspector.getOperations()) {
      if (!operation.operationId) {
        failures.push({
          finding: `${operationLabel(operation)} has no operationId.`,
          remediation: `Add a stable, descriptive camelCase operationId to ${operationLabel(operation)}.`,
        });
        continue;
      }
      const previous = seen.get(operation.operationId);
      if (previous) {
        failures.push({
          finding: `${operationLabel(operation)} duplicates operationId ${operation.operationId} already used by ${previous}.`,
          remediation: `Assign a unique operationId to ${operationLabel(operation)}.`,
        });
      } else {
        seen.set(operation.operationId, operationLabel(operation));
      }
    }
    return failures;
  },

  "CMP-01": (inspector) => inspector.getOperations().flatMap((operation) => {
    const statuses = Object.keys(operation.responses);
    const failures: Failure[] = [];
    if (!statuses.some((status) => /^4\d\d$/.test(status) || status === "4XX" || status === "default")) {
      failures.push({
        finding: `${operationLabel(operation)} declares no 4xx response.`,
        remediation: `Add at least one relevant 4xx response with a documented error schema to ${operationLabel(operation)}.`,
      });
    }
    if (mutatingMethods.has(operation.method)
      && !statuses.some((status) => /^5\d\d$/.test(status) || status === "5XX" || status === "default")) {
      failures.push({
        finding: `${operationLabel(operation)} declares no server-error response.`,
        remediation: `Document a relevant 5xx or default error response for ${operationLabel(operation)}.`,
      });
    }
    return failures;
  }),

  "CMP-02": (inspector) => inspector.getOperations().flatMap((operation) => {
    const failures: Failure[] = [];
    for (const [status, response] of Object.entries(operation.responses)) {
      if (!/^2\d\d$/.test(status) || status === "204") continue;
      if (!responseHasBody(response, inspector)) {
        failures.push({
          finding: `${operationLabel(operation)} ${status} response does not declare typed content.`,
          remediation: `Declare response content and a concrete schema for the ${status} response from ${operationLabel(operation)}, or use 204 when no body is returned.`,
        });
      } else if (!responseHasTypedSchema(response, inspector)) {
        failures.push({
          finding: `${operationLabel(operation)} ${status} response uses an empty or untyped schema.`,
          remediation: `Replace the placeholder with a concrete inline schema or local $ref for ${operationLabel(operation)} ${status}.`,
        });
      }
    }
    return failures;
  }),

  "CMP-03": (inspector) => {
    const document = inspector.getDocument();
    const missing = [
      !getNonEmptyString(document.info.title) && "info.title",
      !getNonEmptyString(document.info.version) && "info.version",
      (!isOpenApiObject(document.info.contact) || Object.keys(document.info.contact).length === 0) && "info.contact",
      (!document.servers || document.servers.length === 0) && "servers",
    ].filter(Boolean);
    return missing.length === 0 ? [] : [{
      finding: `Specification metadata is missing ${missing.join(", ")}.`,
      remediation: `Add ${missing.join(", ")} so consumers can identify, version, contact, and locate the API.`,
    }];
  },
};

export function evaluateOpenApiDocument(document: OpenApiDocument, rubric: Rubric): readonly RuleEvaluation[] {
  const inspector = new OpenApiInspector(document);
  return rubric.categories.flatMap((category) => category.rules.map((rule: RubricRule) => {
    const evaluator = evaluators[rule.id];
    if (!evaluator) throw new Error(`No evaluator registered for rubric rule ${rule.id}`);
    const failures = evaluator(inspector);
    return {
      ruleId: rule.id,
      categoryId: category.id,
      passed: failures.length === 0,
      severity: rule.severity,
      weight: SeverityWeights[rule.severity],
      findings: failures.map((failure) => failure.finding).sort(),
      remediation: failures.map((failure) => failure.remediation).sort(),
    };
  }));
}
