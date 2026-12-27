import type { NestExpressApplication } from "@nestjs/platform-express";
import { SwaggerModule, type OpenAPIObject } from "@nestjs/swagger";
import {
  normalizeIp,
  ThrottlerException,
  ThrottlerStorage,
} from "@nestjs/throttler";
import type { NextFunction, Request, Response } from "express";
import { withDaysFromToday } from "./api-example";
import { toIsoDate } from "./iso-date";
import { createOpenApiDocument } from "./openapi";
import { API_WIDE } from "./throttle";

/** The page with its assets, and the document as JSON. */
const DOCS_PATHS = ["/docs", "/docs-json"];

/** Where Swagger writes the whole document out: as JSON, and in the page's script. */
const DOCUMENT_PATHS = [
  "/docs-json",
  "/docs/swagger-ui-init.js",
  "/docs/docs/swagger-ui-init.js",
];

/**
 * Swagger UI at `/docs` and the document at `/docs-json`. Open in production too: the source
 * is public, so the document gives nothing away, and every route behind it keeps its own
 * guard. No YAML: it is the same document, dumped anew for every request.
 *
 * The document is built once, when somebody first asks for it rather than at every boot.
 */
export function useApiDocs(app: NestExpressApplication): void {
  limitDocs(app);
  redirectToDocs(app);
  keepDocumentForTheDay(app);

  SwaggerModule.setup("docs", app, () => createOpenApiDocument(app), {
    raw: ["json"],
    patchDocumentOnRequest: (_request, _response, document) =>
      withCurrentExamples(document),
  });
}

/**
 * One address for the page. Swagger also serves it at `/docs/` and `/docs/index.html`, where
 * the document's server, `.`, would name `/docs/` rather than the API beside it. The redirect
 * is relative for the same reason the server is: `/api/docs` has to stay on the site's proxy.
 */
function redirectToDocs(app: NestExpressApplication): void {
  app.use(
    "/docs",
    (request: Request, response: Response, next: NextFunction) => {
      // Inside the mount `/docs` and `/docs/` are both `/`: only the original URL differs.
      const [address = ""] = request.originalUrl.split("?");

      if (
        request.path === "/index.html" ||
        (request.path === "/" && address.endsWith("/"))
      ) {
        response.redirect("../docs");
        return;
      }

      next();
    },
  );
}

/**
 * Each written-out document is kept for the UTC day its examples are counted from. Swagger
 * would patch and serialise it for every request, and `limitDocs` does not bound that: a
 * client calling the API past the site's proxy picks its own rate-limit bucket.
 *
 * Exact routes, one kept answer each, so no spelling of an address adds another.
 */
function keepDocumentForTheDay(app: NestExpressApplication): void {
  for (const path of DOCUMENT_PATHS) {
    let kept: { day: string; type: string; body: string } | null = null;

    app
      .getHttpAdapter()
      .getInstance()
      .get(path, (_request, response, next) => {
        // Read before the document is built: one built across midnight is not kept a day long.
        const day = toIsoDate(new Date());

        if (kept?.day === day) {
          response.type(kept.type).send(kept.body);
          return;
        }

        const send = response.send.bind(response);
        response.send = (body: unknown) => {
          // `send` calls itself again for some bodies; the first call is the answer.
          response.send = send;
          const type = response.get("Content-Type");
          if (
            response.statusCode === 200 &&
            typeof body === "string" &&
            type !== undefined
          ) {
            kept = { day, type, body };
          }
          return send(body);
        };

        next();
      });
  }
}

/**
 * The document with the days its examples name counted from today. Building it again would
 * not do: `@nestjs/swagger` keeps a DTO's metadata on its class, and the first build wins.
 */
function withCurrentExamples(document: OpenAPIObject): OpenAPIObject {
  const schemas = Object.entries(document.components?.schemas ?? {}).map(
    ([name, schema]): [string, typeof schema] => {
      const example: unknown = "example" in schema ? schema.example : undefined;

      return [
        name,
        typeof example === "object" && example !== null
          ? { ...schema, example: withDaysFromToday(example) }
          : schema,
      ];
    },
  );

  return {
    ...document,
    components: {
      ...document.components,
      schemas: Object.fromEntries(schemas),
    },
  };
}

/**
 * The API-wide limit, by hand: Swagger mounts its routes on Express, where no Nest guard
 * runs. The counter is the guard's own
 * store, keyed by the address the way the guard reads it.
 */
function limitDocs(app: NestExpressApplication): void {
  const storage = app.get<ThrottlerStorage>(ThrottlerStorage);
  const { ttl, limit } = API_WIDE;

  app.use(
    DOCS_PATHS,
    async (request: Request, response: Response, next: NextFunction) => {
      const { isBlocked, timeToBlockExpire } = await storage.increment(
        `docs-${normalizeIp(request.ip ?? "")}`,
        ttl,
        limit,
        ttl,
        "default",
      );

      if (isBlocked) {
        response.setHeader("Retry-After", timeToBlockExpire);
        // Reaches `ApiErrorFilter` as a guard's refusal does.
        throw new ThrottlerException();
      }

      next();
    },
  );
}
