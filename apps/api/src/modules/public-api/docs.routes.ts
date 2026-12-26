/** ما يقرؤه المبرمج قبل أن يبدأ، بلا مفتاح: وصف المسارات لأدواته، والدليل نصاً لمساعده الذكي */
import { apiGuideText, apiRouteOf } from "@dahab/shared";
import { z } from "zod";
import type { App } from "../../http/module.ts";

/** لا يتغير إلا مع نسخة جديدة من السيرفر */
const CACHED = "public, max-age=3600";

export function docsRoutes(v1: App, origin: string): void {
  let openApi: object | undefined;
  v1.get("/openapi.json", { schema: { hide: true } }, async (_request, reply) => {
    openApi ??= describeApi(v1.swagger().paths ?? {}, origin);
    return reply.header("cache-control", CACHED).send(openApi);
  });
  v1.get(
    "/guide.md",
    { schema: { hide: true, querystring: z.object({ lang: z.enum(["ar", "en"]).default("en") }) } },
    async (request, reply) =>
      reply
        .type("text/markdown; charset=utf-8")
        .header("cache-control", CACHED)
        .send(apiGuideText(request.query.lang, origin)),
  );
}

/** مسارات /v1 وحدها. بقية السيرفر لشاشاتنا، ولا يُنشر وصفها */
function describeApi(all: Record<string, object | undefined>, origin: string): object {
  const paths = Object.entries(all).filter(([path]) => path.startsWith("/v1/"));
  return {
    openapi: "3.0.3",
    info: {
      title: "Dahab Express API",
      version: "1",
      description: `Guide: ${origin}/v1/guide.md`,
    },
    servers: [{ url: origin }],
    components: { securitySchemes: { key: { type: "http", scheme: "bearer" } } },
    security: [{ key: [] }],
    paths: Object.fromEntries(
      paths.map(([path, methods]) => [
        path,
        Object.fromEntries(
          Object.entries(methods ?? {}).map(([method, operation]) => {
            const route = apiRouteOf(`${method.toUpperCase()} ${path}`);
            return [method, { summary: route?.en, description: route?.ar, ...operation }];
          }),
        ),
      ]),
    ),
  };
}
