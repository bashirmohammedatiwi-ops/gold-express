import { Client } from "pg";
import { vi } from "vitest";

function textOf(query: unknown) {
  if (typeof query === "string") return query;
  if (query && typeof query === "object" && "text" in query && typeof query.text === "string")
    return query.text;
  return "";
}

/** نعدّ الاستعلامات دون معاملاتها. سرعة الجهاز وأعماله الأخرى تتغير وقت الاختبار. */
export async function observeQueries<T>(run: () => Promise<T>) {
  const spy = vi.spyOn(Client.prototype, "query");
  try {
    const value = await run();
    return { value, statements: spy.mock.calls.map(([q]) => textOf(q)) };
  } finally {
    spy.mockRestore();
  }
}
