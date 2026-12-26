/** ما يرسله نظام لا نعرفه: JSON أو نموذج، وقد يخطئ في تسمية نوعه */
import type { App } from "../../../http/module.ts";
import { ApiProblem } from "../api-problem.ts";

/** ‎billing[phone]=0770‎ كما ترسله أنظمة PHP */
const pathIn = (name: string): string => name.replace(/\[(.*?)\]/g, (_, key) => key && `.${key}`);

function readSent(text: string): unknown {
  if (text.trim() === "") return [];
  try {
    return JSON.parse(text);
  } catch {
    const form = [...new URLSearchParams(text)].map(([name, value]) => [pathIn(name), value]);
    if (!text.includes("=")) throw new ApiProblem(400, "bad_request");
    return Object.fromEntries(form);
  }
}

export function acceptAnyBody(app: App): void {
  app.removeAllContentTypeParsers();
  app.addContentTypeParser("*", { parseAs: "string" }, (_request, body, done) => {
    try {
      done(null, readSent(body as string));
    } catch (error) {
      done(error as Error);
    }
  });
}
