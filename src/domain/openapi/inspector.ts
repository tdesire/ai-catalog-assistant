import {
  HttpMethodSchema,
  type NormalizedOperation,
  type OpenApiDocument,
  type OpenApiObject,
} from "./types.js";

function isObject(value: unknown): value is OpenApiObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0
    ? value.trim()
    : undefined;
}

export class OpenApiInspector {
  constructor(private readonly document: OpenApiDocument) {}

  getDocument(): OpenApiDocument {
    return this.document;
  }

  getOperations(): readonly NormalizedOperation[] {
    const operations: NormalizedOperation[] = [];

    for (const path of Object.keys(this.document.paths).sort()) {
      const pathItemValue = this.document.paths[path];
      if (!isObject(pathItemValue)) continue;

      const inheritedParameters = this.resolveParameterArray(pathItemValue.parameters);

      for (const [key, value] of Object.entries(pathItemValue)) {
        const parsedMethod = HttpMethodSchema.safeParse(key.toLowerCase());
        if (!parsedMethod.success || !isObject(value)) continue;

        const operationParameters = this.resolveParameterArray(value.parameters);
        const responses = isObject(value.responses) ? value.responses : {};
        const security = Array.isArray(value.security)
          ? value.security.filter(isObject)
          : undefined;

        operations.push({
          method: parsedMethod.data,
          path,
          operation: value,
          pathItem: pathItemValue,
          operationId: nonEmptyString(value.operationId),
          summary: nonEmptyString(value.summary),
          description: nonEmptyString(value.description),
          parameters: [...inheritedParameters, ...operationParameters],
          responses,
          security,
          location: `${parsedMethod.data.toUpperCase()} ${path}`,
        });
      }
    }

    return operations.sort((a, b) =>
      a.path.localeCompare(b.path) || a.method.localeCompare(b.method),
    );
  }

  resolveLocalReference(reference: string): unknown {
    if (!reference.startsWith("#/")) return undefined;

    let current: unknown = this.document;
    for (const rawSegment of reference.slice(2).split("/")) {
      const segment = rawSegment.replace(/~1/g, "/").replace(/~0/g, "~");
      if (!isObject(current) || !(segment in current)) return undefined;
      current = current[segment];
    }

    return current;
  }

  dereference(value: unknown): unknown {
    if (!isObject(value)) return value;
    const reference = nonEmptyString(value.$ref);
    return reference ? this.resolveLocalReference(reference) ?? value : value;
  }

  walkObjects(visitor: (value: OpenApiObject, location: string) => void): void {
    const visit = (value: unknown, location: string): void => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => visit(item, `${location}[${index}]`));
        return;
      }

      if (!isObject(value)) return;
      visitor(value, location);
      for (const [key, child] of Object.entries(value)) {
        visit(child, location ? `${location}.${key}` : key);
      }
    };

    visit(this.document, "");
  }

  private resolveParameterArray(value: unknown): OpenApiObject[] {
    if (!Array.isArray(value)) return [];

    return value
      .map((parameter) => this.dereference(parameter))
      .filter(isObject);
  }
}

export function isOpenApiObject(value: unknown): value is OpenApiObject {
  return isObject(value);
}

export function getNonEmptyString(value: unknown): string | undefined {
  return nonEmptyString(value);
}