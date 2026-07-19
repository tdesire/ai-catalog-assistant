import {
  resolve,
} from "node:path";

import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
} from "fastify";

import {
  registerErrorHandler,
} from "./errors/error-handler.js";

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

import {
  healthRoute,
} from "./routes/health.route.js";

import {
  CatalogService,
} from "./services/catalog.service.js";

import {
  SpecAssessmentService,
} from "./services/spec-assessment.service.js";

export interface ApplicationRepositories {
  catalog: CatalogRepository;
  rubric: RubricRepository;
  specs: SpecRepository;
}

export interface ApplicationServices {
  catalog: CatalogService;
  specAssessment: SpecAssessmentService;
}

export interface ApplicationDataPaths {
  catalogFile: string;
  rubricFile: string;
  specsDirectory: string;
}

export interface BuildAppOptions {
  logger?:
    FastifyServerOptions["logger"];

  repositories?:
    ApplicationRepositories;

  dataPaths?:
    Partial<ApplicationDataPaths>;

  services?:
    ApplicationServices;
}

declare module "fastify" {
  interface FastifyInstance {
    repositories:
      ApplicationRepositories;

    services:
      ApplicationServices;
  }
}

const defaultDataPaths:
  ApplicationDataPaths = {
    catalogFile: resolve(
      process.cwd(),
      "data/catalog.json",
    ),

    rubricFile: resolve(
      process.cwd(),
      "data/rubric.json",
    ),

    specsDirectory: resolve(
      process.cwd(),
      "data/specs",
    ),
  };

async function createRepositories(
  dataPaths: ApplicationDataPaths,
): Promise<ApplicationRepositories> {
  const [
    catalog,
    rubric,
    specs,
  ] = await Promise.all([
    FileCatalogRepository.create(
      dataPaths.catalogFile,
    ),

    FileRubricRepository.create(
      dataPaths.rubricFile,
    ),

    FileSpecRepository.create(
      dataPaths.specsDirectory,
    ),
  ]);

  return {
    catalog,
    rubric,
    specs,
  };
}

export async function buildApp(
  options: BuildAppOptions = {},
): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      options.logger ?? true,
  });

  const dataPaths = {
    ...defaultDataPaths,
    ...options.dataPaths,
  };

  const repositories =
    options.repositories
    ?? await createRepositories(
      dataPaths,
    );

  const services =
    options.services
    ?? {
      catalog: new CatalogService(
        repositories.catalog,
      ),

      specAssessment:
        new SpecAssessmentService(
          repositories.specs,
          repositories.rubric,
        ),
    };

  app.decorate(
    "repositories",
    repositories,
  );

  app.decorate(
    "services",
    services,
  );

  registerErrorHandler(app);

  app.register(
    healthRoute,
  );

  return app;
}