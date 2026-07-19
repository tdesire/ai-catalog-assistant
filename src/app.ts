import { resolve } from "node:path";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import { parseEnvironment } from "./config/env.js";
import { registerErrorHandler } from "./errors/error-handler.js";
import { FallbackPlanner } from "./orchestration/fallback-planner.js";
import {
  OpenAiPlanner,
  OpenAiStructuredPlanClient,
  type StructuredPlanClient,
} from "./orchestration/openai-planner.js";
import { createPlannerContext } from "./orchestration/planner-context.js";
import { ResilientPlanner, type Planner } from "./orchestration/planner.js";
import {
  FileCatalogRepository,
  type CatalogRepository,
} from "./repositories/catalog.repository.js";
import {
  FileRubricRepository,
  type RubricRepository,
} from "./repositories/rubric.repository.js";
import {
  FileSpecRepository,
  type SpecRepository,
} from "./repositories/spec.repository.js";
import { assistantRoute } from "./routes/assistant.route.js";
import { healthRoute } from "./routes/health.route.js";
import { AssistantService } from "./services/assistant.service.js";
import { CatalogService } from "./services/catalog.service.js";
import { SpecAssessmentService } from "./services/spec-assessment.service.js";

export interface ApplicationRepositories {
  catalog: CatalogRepository;
  rubric: RubricRepository;
  specs: SpecRepository;
}

export interface ApplicationServices {
  catalog: CatalogService;
  specAssessment: SpecAssessmentService;
  planner: Planner;
  assistant: AssistantService;
}

export interface ApplicationDataPaths {
  catalogFile: string;
  rubricFile: string;
  specsDirectory: string;
}

export interface BuildAppOptions {
  logger?: FastifyServerOptions["logger"];
  repositories?: ApplicationRepositories;
  dataPaths?: Partial<ApplicationDataPaths>;
  services?: ApplicationServices;
  plannerClient?: StructuredPlanClient;
}

declare module "fastify" {
  interface FastifyInstance {
    repositories: ApplicationRepositories;
    services: ApplicationServices;
  }
}

const defaultDataPaths: ApplicationDataPaths = {
  catalogFile: resolve(process.cwd(), "data/catalog.json"),
  rubricFile: resolve(process.cwd(), "data/rubric.json"),
  specsDirectory: resolve(process.cwd(), "data/specs"),
};

async function createRepositories(
  dataPaths: ApplicationDataPaths,
): Promise<ApplicationRepositories> {
  const [catalog, rubric, specs] = await Promise.all([
    FileCatalogRepository.create(dataPaths.catalogFile),
    FileRubricRepository.create(dataPaths.rubricFile),
    FileSpecRepository.create(dataPaths.specsDirectory),
  ]);
  return { catalog, rubric, specs };
}

function createPlanner(
  repositories: ApplicationRepositories,
  client?: StructuredPlanClient,
): Planner {
  const environment = parseEnvironment();
  const context = createPlannerContext(repositories.catalog, repositories.specs);
  const fallback = new FallbackPlanner(context);

  const primaryClient = client
    ?? (environment.OPENAI_API_KEY
      ? new OpenAiStructuredPlanClient(
          environment.OPENAI_API_KEY,
          environment.OPENAI_MODEL,
        )
      : undefined);

  const primary = primaryClient
    ? new OpenAiPlanner(primaryClient, context, environment.OPENAI_TIMEOUT_MS)
    : undefined;

  return new ResilientPlanner(primary, fallback);
}

export async function buildApp(
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? true });
  const dataPaths = { ...defaultDataPaths, ...options.dataPaths };
  const repositories = options.repositories ?? await createRepositories(dataPaths);

  const services = options.services ?? (() => {
    const catalog = new CatalogService(repositories.catalog);
    const specAssessment = new SpecAssessmentService(
      repositories.specs,
      repositories.rubric,
    );
    const planner = createPlanner(repositories, options.plannerClient);
    return {
      catalog,
      specAssessment,
      planner,
      assistant: new AssistantService(planner, catalog, specAssessment),
    };
  })();

  app.decorate("repositories", repositories);
  app.decorate("services", services);
  registerErrorHandler(app);
  app.register(healthRoute);
  app.register(assistantRoute);
  return app;
}