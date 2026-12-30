/** الأخطاء كما تصل مبرمج التاجر: رمز ثابت، واسم الحقل كما أرسله، وشرح بلغتين */
import { API_ERRORS, type ApiErrorBody, type ApiErrorCode, isApiErrorCode } from "@dahab/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import type { z } from "zod";
import { AppError, fromDatabase } from "../../lib/errors.ts";

interface FieldProblem {
  field: string;
  code: ApiErrorCode;
}

export class ApiProblem extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly fields: readonly FieldProblem[];

  constructor(status: number, code: ApiErrorCode, field?: string) {
    super(code);
    this.status = status;
    this.code = code;
    this.fields = field === undefined ? [] : [{ field, code }];
  }

  /** الرمز الأول هو رمز الطلب كله، والباقي في الحقول */
  static ofFields(first: FieldProblem, ...others: FieldProblem[]): ApiProblem {
    const problem = new ApiProblem(422, first.code);
    return Object.assign(problem, { fields: [first, ...others] });
  }
}

const textsOf = (code: ApiErrorCode) => ({
  code,
  message: API_ERRORS[code].ar,
  message_en: API_ERRORS[code].en,
});
export const bodyOf = ({ code, fields }: ApiProblem): ApiErrorBody => ({
  error: {
    ...textsOf(code),
    fields: fields.map(({ field, code: one }) => ({ field, ...textsOf(one) })),
  },
});

const at = (sent: unknown, path: readonly PropertyKey[]): unknown =>
  path.reduce<unknown>(
    (value, key) =>
      typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined,
    sent,
  );

type Issue = Pick<z.core.$ZodIssue, "code" | "path"> & { params?: unknown; origin?: unknown };
function codeOf(issue: Issue, sent: unknown): ApiErrorCode {
  const own = (issue.params as { api?: ApiErrorCode } | undefined)?.api;
  if (own) return own;
  const value = at(sent, issue.path);
  if (value === undefined || value === null || value === "") return "required";
  if (issue.code === "invalid_type") return "wrong_type";
  if (String(issue.path.at(-1)).startsWith("phone")) return "invalid_phone";
  // الرقم في الرابط يصل نصاً، وخطؤه في مقداره لا في طوله
  const isText = issue.origin === undefined ? typeof value === "string" : issue.origin === "string";
  if (issue.code === "too_big") return isText ? "too_long" : "out_of_range";
  if (issue.code === "too_small") return isText ? "too_short" : "out_of_range";
  return "invalid";
}

/** من فحص Zod. واحد لكل حقل، والأول أوضحها */
export function problemOf(issues: readonly Issue[], sent: unknown): ApiProblem {
  const byField = new Map<string, FieldProblem>();
  for (const issue of issues) {
    const field = issue.path.join(".");
    if (!byField.has(field)) byField.set(field, { field, code: codeOf(issue, sent) });
  }
  const [first, ...others] = byField.values();
  return first ? ApiProblem.ofFields(first, ...others) : new ApiProblem(422, "invalid");
}

/** أسماء حقول خدماتنا كما يعرفها المبرمج */
const PUBLIC_NAMES: Record<string, string> = {
  areaId: "area",
  storeId: "store_id",
  governorate: "province",
  codAmount: "cod_amount",
  declaredValue: "declared_value",
  photoIds: "photo_ids",
  day: "time",
  postponedTo: "date",
};
/** قيمة رفضتها خدماتنا، ولرفض هذا الحقل عندنا سبب واحد نسميه له */
const FIELD_CODES: Record<string, ApiErrorCode> = {
  day: "pickup_time_gone",
  postponedTo: "date_not_open",
  number: "unknown_shipment",
  photoIds: "photos_needed",
  photo: "not_a_photo",
  url: "invalid_url",
};
/** رموز خدماتنا التي لها اسم آخر عنده */
const PUBLIC_CODES: Record<string, ApiErrorCode> = {
  partner_key: "key_not_allowed",
  phone_clash: "phone_not_allowed",
  exports_busy: "busy",
  unauthenticated: "bad_key",
  change_not_allowed: "cannot_change_now",
  many_photos: "daily_limit",
  many_reports: "daily_limit",
  stores_closed: "store_closed",
  too_many: "ask_branch",
};

function fromService({ status, code, fields = {} }: AppError): ApiProblem {
  const [first = ""] = Object.keys(fields);
  const named = code === "invalid" ? FIELD_CODES[first] : undefined;
  const known = named ?? PUBLIC_CODES[code] ?? (isApiErrorCode(code) ? code : "bad_request");
  const problem = new ApiProblem(status, known);
  const wrong = Object.keys(fields).map((field) => ({
    field: PUBLIC_NAMES[field] ?? field,
    code: known,
  }));
  return Object.assign(problem, { fields: wrong });
}

/** أي خطأ حدث، بالشكل الذي يُرسل */
export function asProblem(error: unknown, request: FastifyRequest): ApiProblem {
  if (error instanceof ApiProblem) return error;
  const ours = error instanceof AppError ? error : fromDatabase(error, request.log);
  if (ours) return fromService(ours);
  if (hasZodFastifySchemaValidationErrors(error)) {
    if (error.validationContext === "params") return new ApiProblem(404, "not_found");
    const issues = error.validation.map(({ keyword, instancePath, params }) => ({
      code: keyword as Issue["code"],
      path: instancePath.split("/").filter(Boolean),
      ...{ params: params.params, origin: params.origin },
    }));
    const part = error.validationContext === "body" ? request.body : request.query;
    return problemOf(issues, part);
  }
  const status = (error as { statusCode?: number }).statusCode ?? 500;
  if (status === 429) return new ApiProblem(429, "rate_limited");
  if (status < 500) return new ApiProblem(status, "bad_request");
  request.log.error(error);
  return new ApiProblem(500, "internal");
}

export function sendProblem(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  const problem = asProblem(error, request);
  request.apiCode = problem.code;
  if (problem.status === 429) reply.header("Retry-After", "60");
  if (problem.status === 401) reply.header("WWW-Authenticate", "Bearer");
  return reply.status(problem.status).send(bodyOf(problem));
}
