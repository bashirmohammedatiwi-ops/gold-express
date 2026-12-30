/** كل ما يفتحه السيرفر، من وثيقته. المسار الجديد يدخل الفحص وحده */
import { app } from "./company.ts";

export interface Schema {
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
  enum?: unknown[];
  const?: unknown;
  format?: string;
  pattern?: string;
  minLength?: number;
  minItems?: number;
  minimum?: number;
  exclusiveMinimum?: boolean | number;
  nullable?: boolean;
  $ref?: string;
}
interface Parameter {
  name: string;
  in: "path" | "query" | "header";
  required?: boolean;
  schema: Schema;
}
interface Documented {
  parameters?: Parameter[];
  requestBody?: { content: Record<string, { schema: Schema }> };
}
export interface Operation {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  query: Parameter[];
  body: Schema | null;
  /** من يدخل منه: موظف بجلسته، أو موظف تاجر أو شريك أو شركة توصيل بجلسته، أو نظام بمفتاح */
  door: "staff" | "merchant" | "partner" | "carrier" | "key";
}

/** ملفات المندوب من تطبيقه: my- هنا له لا للتاجر */
const OF_COURIER = ["/api/exports/my-days", "/api/exports/my-manifest"];
const doorOf = (path: string): Operation["door"] => {
  if (path.startsWith("/v1/")) return "key";
  if (OF_COURIER.includes(path)) return "staff";
  if (/^\/api\/(carrier-app\/|exports\/portal-)/.test(path)) return "carrier";
  if (/^\/api\/(merchant-app\/partner(\/|$)|exports\/(partner-shop|my-commission))/.test(path))
    return "partner";
  return /^\/api\/(merchant-app\/|exports\/my-)/.test(path) ? "merchant" : "staff";
};

const { paths, components } = (await app.inject("/api/openapi.json")).json() as {
  paths: Record<string, Record<string, Documented>>;
  components: { schemas: Record<string, Schema> };
};
export const resolved = (schema: Schema): Schema =>
  schema.$ref ? resolved(components.schemas[schema.$ref.split("/").at(-1) ?? ""] ?? {}) : schema;

export const operations: Operation[] = Object.entries(paths).flatMap(([path, methods]) =>
  Object.entries(methods).map(([method, { parameters = [], requestBody }]) => ({
    method: method.toUpperCase() as Operation["method"],
    path,
    query: parameters.filter((one) => one.in === "query"),
    body: requestBody?.content["application/json"]?.schema ?? null,
    door: doorOf(path),
  })),
);
export const nameOf = ({ method, path }: Operation): string => `${method} ${path}`;
