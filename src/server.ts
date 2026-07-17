import {
  buildApp,
} from "./app.js";

import {
  parseEnvironment,
} from "./config/env.js";

const environment =
  parseEnvironment();

const app = await buildApp({
  logger: {
    level:
      environment.LOG_LEVEL,
  },
});

let isShuttingDown = false;

async function shutdown(
  signal: NodeJS.Signals,
): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;

  app.log.info(
    {
      signal,
    },
    "Shutdown signal received",
  );

  try {
    await app.close();

    app.log.info(
      "Server closed cleanly",
    );

    process.exitCode = 0;
  } catch (error) {
    app.log.error(
      {
        err: error,
      },
      "Failed to close server cleanly",
    );

    process.exitCode = 1;
  }
}

process.once(
  "SIGINT",
  () => {
    void shutdown("SIGINT");
  },
);

process.once(
  "SIGTERM",
  () => {
    void shutdown("SIGTERM");
  },
);

try {
  await app.listen({
    host: environment.HOST,
    port: environment.PORT,
  });
} catch (error) {
  app.log.error(
    {
      err: error,
    },
    "Failed to start server",
  );

  process.exitCode = 1;
}