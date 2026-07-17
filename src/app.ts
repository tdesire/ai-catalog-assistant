import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";
import { registerErrorHandler } from "./errors/error-handler.js";
import { healthRoute } from "./routes/health.route.js";

export interface BuildAppOptions {
  logger?: FastifyServerOptions["logger"];
}

export function buildApp(
  options: BuildAppOptions = {},
): FastifyInstance {
  const app = Fastify({
    logger: options.logger ?? true,
  });

  registerErrorHandler(app);
  app.register(healthRoute);

  return app;
}