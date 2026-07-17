import type {
  FastifyError,
  FastifyInstance,
} from "fastify";

import { ApplicationError } from "./application-error.js";

interface ErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export function registerErrorHandler(
  app: FastifyInstance,
): void {
  app.setErrorHandler(
    (
      error: FastifyError | Error,
      request,
      reply,
    ) => {
      if (error instanceof ApplicationError) {
        request.log.warn(
          {
            err: error,
            code: error.code,
          },
          "Request failed with an application error",
        );

        const response: ErrorResponse = {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details === undefined
              ? {}
              : {
                  details: error.details,
                }),
          },
        };

        return reply
          .status(error.statusCode)
          .send(response);
      }

      request.log.error(
        {
          err: error,
        },
        "Unhandled request error",
      );

      return reply.status(500).send({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "An unexpected error occurred.",
        },
      } satisfies ErrorResponse);
    },
  );
}