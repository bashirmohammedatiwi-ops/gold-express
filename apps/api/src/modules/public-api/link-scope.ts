/** ما يشترك فيه كل مسار في /v1 أينما كان قسمه: شكل الخطأ، والجسم الفارغ، وسجل طلبات المفتاح */
import type { Db } from "../../db/client.ts";
import type { App } from "../../http/module.ts";
import { sendProblem } from "./api-problem.ts";
import { logRequest } from "./request-log.ts";

export function linkScope(v1: App, db: Db): void {
  v1.setErrorHandler(sendProblem);
  acceptEmptyJson(v1);
  v1.addHook("onResponse", (request, reply) =>
    logRequest(db, request, reply).catch((error) => v1.log.error(error, "api request not logged")),
  );
}

/** مكتبات كثيرة ترسل نوع JSON مع كل طلب، ولو كان إلغاءً بلا جسم */
function acceptEmptyJson(v1: App): void {
  const parse = v1.getDefaultJsonParser("error", "error");
  v1.removeContentTypeParser("application/json");
  v1.addContentTypeParser("application/json", { parseAs: "string" }, (request, body, done) =>
    body === "" ? done(null, undefined) : parse(request, body as string, done),
  );
}
