import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test, TestingModule } from "@nestjs/testing";
import { createBookingSchema } from "@repo/contracts";
import request from "supertest";
import { AppModule } from "../../src/app.module";
import { useApiDocs } from "../../src/common/api-docs";
import { API_WIDE } from "../../src/common/throttle";

type Document = {
  components: { schemas: Record<string, { example?: unknown }> };
};

/** `/docs` as main.ts serves it: open to everybody, so held to the limit a route has. */
describe("API docs (e2e)", () => {
  let app: NestExpressApplication;

  const get = (path: string) => request(app.getHttpServer()).get(path);

  // An app of its own each time: the limiter counts in the memory of one.
  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>();
    useApiDocs(app);
    await app.init();
  });

  afterEach(async () => {
    jest.useRealTimers();
    await app.close();
  });

  it("serves the page and the document as JSON, and no YAML", async () => {
    await get("/docs").expect(200).expect("Content-Type", /html/);
    await get("/docs/swagger-ui-init.js").expect(200);
    await get("/docs-json").expect(200).expect("Content-Type", /json/);
    await get("/docs-yaml").expect(404);
  });

  it("sends the page's other addresses to /docs, where its server names the API", async () => {
    for (const path of ["/docs/", "/docs/index.html", "/docs/?from=link"]) {
      const { headers } = await get(path).expect(302);

      const at = (origin: string) =>
        new URL(String(headers["location"]), `${origin}${path}`).href;

      expect(at("http://api.test")).toBe("http://api.test/docs");
      // Through the site's proxy, which passes the header on as it is.
      expect(at("http://site.test/api")).toBe("http://site.test/api/docs");
    }
  });

  it("answers 429 past the API-wide limit, page and document counted together", async () => {
    for (let sent = 0; sent < API_WIDE.limit; sent++) {
      await get(sent % 2 === 0 ? "/docs" : "/docs-json").expect(200);
    }

    for (const path of ["/docs", "/docs/swagger-ui-init.js", "/docs-json"]) {
      const limited = await get(path).expect(429);

      expect(limited.body).toMatchObject({
        statusCode: 429,
        code: "TOO_MANY_REQUESTS",
      });
      expect(limited.headers["retry-after"]).toMatch(/^\d+$/);
    }

    // A counter of its own: the routes stay open to a reader who used it up.
    await get("/").expect(200);
  });

  it("writes the document out once a day, whatever address asks for it", async () => {
    const paths = ["/docs-json", "/docs/swagger-ui-init.js"];
    const first = await Promise.all(paths.map((path) => get(path).expect(200)));

    const stringify = jest.spyOn(JSON, "stringify");

    try {
      for (const [index, path] of paths.entries()) {
        const again = await get(path).expect(200);

        expect(again.text).toBe(first[index]?.text);
        expect(again.headers["content-type"]).toBe(
          first[index]?.headers["content-type"],
        );
      }
      await get("/DOCS-json/").expect(200);

      const documents = stringify.mock.calls.filter(
        ([value]: unknown[]) =>
          typeof value === "object" &&
          value !== null &&
          ("openapi" in value || "swaggerDoc" in value),
      );
      expect(documents).toEqual([]);
    } finally {
      stringify.mockRestore();
    }
  });

  it("offers a stay still ahead however long the process has run", async () => {
    const bookingExample = async () => {
      const response = await get("/docs-json").expect(200);

      return (response.body as Document).components.schemas["CreateBookingDto"]
        ?.example;
    };

    const first = await bookingExample();

    // Only the clock: the server and the sockets keep their real timers.
    jest.useFakeTimers({
      now: Date.now() + 60 * 24 * 60 * 60 * 1000,
      doNotFake: [
        "hrtime",
        "nextTick",
        "performance",
        "queueMicrotask",
        "setImmediate",
        "clearImmediate",
        "setInterval",
        "clearInterval",
        "setTimeout",
        "clearTimeout",
      ],
    });

    expect(createBookingSchema.safeParse(first).success).toBe(false);

    const later = await bookingExample();
    const { text: page } = await get("/docs/swagger-ui-init.js").expect(200);

    expect(createBookingSchema.safeParse(later).success).toBe(true);
    expect(page).toContain((later as { from: string }).from);
  });
});
