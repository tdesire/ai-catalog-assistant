export interface ApplicationErrorOptions {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  cause?: unknown;
}

export class ApplicationError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(options: ApplicationErrorOptions) {
    super(options.message, {
      cause: options.cause,
    });

    this.name = "ApplicationError";
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
  }
}