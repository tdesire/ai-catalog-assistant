import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { ApplicationError } from "../errors/application-error.js";

const AssistantQuerySchema = z.object({ query: z.string().trim().min(1).max(4000) }).strict();

export const assistantRoute: FastifyPluginAsync = async (app) => {
  app.post("/api/assistant/query", async (request, reply) => {
    const parsed = AssistantQuerySchema.safeParse(request.body);
    if (!parsed.success) {
      throw new ApplicationError({ statusCode: 400, code: "INVALID_ASSISTANT_QUERY", message: "Request body must contain a non-empty query string.", details: parsed.error.flatten() });
    }
    return reply.send(await app.services.assistant.query(parsed.data.query));
  });
};