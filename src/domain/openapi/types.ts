import { z } from "zod";

export const OpenApiDocumentSchema = z
  .object({
    openapi: z.string().trim().min(1),

    info: z
      .object({
        title: z.string().optional(),
        version: z.string().optional(),
      })
      .loose(),

    paths: z.record(
      z.string(),
      z.unknown(),
    ),

    servers: z
      .array(
        z
          .object({
            url: z.string(),
          })
          .loose(),
      )
      .optional(),

    security: z
      .array(
        z.record(
          z.string(),
          z.array(z.string()),
        ),
      )
      .optional(),

    components: z
      .record(
        z.string(),
        z.unknown(),
      )
      .optional(),
  })
  .loose();

export type OpenApiDocument = z.infer<
  typeof OpenApiDocumentSchema
>;