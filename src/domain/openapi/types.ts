import { z } from "zod";

export const HttpMethodSchema = z.enum([
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
]);

export type HttpMethod = z.infer<typeof HttpMethodSchema>;

export const OpenApiDocumentSchema = z
  .object({
    openapi: z.string().trim().min(1),
    info: z
      .object({
        title: z.string().optional(),
        version: z.string().optional(),
        description: z.string().optional(),
        contact: z.record(z.string(), z.unknown()).optional(),
      })
      .loose(),
    paths: z.record(z.string(), z.unknown()),
    servers: z
      .array(
        z
          .object({
            url: z.string(),
          })
          .loose(),
      )
      .optional(),
    security: z.array(z.record(z.string(), z.array(z.string()))).optional(),
    components: z.record(z.string(), z.unknown()).optional(),
  })
  .loose();

export type OpenApiDocument = z.infer<typeof OpenApiDocumentSchema>;
export type OpenApiObject = Record<string, unknown>;

export interface NormalizedOperation {
  method: HttpMethod;
  path: string;
  operation: OpenApiObject;
  pathItem: OpenApiObject;
  operationId?: string;
  summary?: string;
  description?: string;
  parameters: readonly OpenApiObject[];
  responses: Readonly<Record<string, unknown>>;
  security: readonly OpenApiObject[] | undefined;
  location: string;
}