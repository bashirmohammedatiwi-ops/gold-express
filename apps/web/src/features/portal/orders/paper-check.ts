import { MAX_PAPERS, normalizeCode, type OwnPaperMatches } from "@dahab/shared";
import { RequestError } from "@/lib/api";
import { numberOrNull } from "@/lib/form";
import { own } from "../api";

export { MAX_PAPERS };

const MAX_CODE = 120;
type Match = OwnPaperMatches[number];
export type Paper = {
  line: number;
  code: string;
  result: Match | { status: "duplicate"; first: number } | { status: "waiting" };
};

export function readPapers(written: string) {
  const first = new Map<string, number>();
  const rows: Paper[] = [];
  for (const [index, value] of written.split(/\r\n?|\n/).entries()) {
    const code = value.trim();
    if (!code) continue;
    if (rows.length === MAX_PAPERS)
      return {
        rows: [],
        error: `الحد ${MAX_PAPERS} وصلاً في المرة الواحدة. قسّم القائمة ثم أعد المطابقة.`,
      };
    const line = index + 1;
    if (code.length > MAX_CODE)
      return { rows: [], error: `السطر ${line} أطول من ${MAX_CODE} حرفاً. تأكد من رقم الوصل.` };
    // الرقم يتساوى بالعربية واللاتينية، أما وصلا متجر بحرفين مختلفين فقد يخصّان طلبين.
    const normalized = normalizeCode(code);
    const key = /^\d+$/.test(normalized) ? normalized : code;
    const previous = first.get(key);
    if (previous === undefined) first.set(key, line);
    rows.push({
      line,
      code,
      result:
        previous === undefined ? { status: "waiting" } : { status: "duplicate", first: previous },
    });
  }
  return { rows, error: "" };
}

/** قد يحمل الطلب نفسه ملصقاً ووصلاً مختلفين. يُعدّ عند أول ظهور له في الورق. */
function countOnce(rows: Paper[]): Paper[] {
  const seen = new Map<string, number>();
  return rows.map((row) => {
    if (row.result.status !== "matched") return row;
    const number = row.result.number;
    const first = seen.get(number);
    if (first !== undefined) return { ...row, result: { status: "duplicate", first } };
    seen.set(number, row.line);
    return row;
  });
}

export async function checkPapers(
  rows: Paper[],
  storeId: string,
  controller: AbortController,
  update: (papers: Paper[]) => void,
  stop: (problem: string) => void,
) {
  const pending = rows.filter((row) => row.result.status === "waiting");
  try {
    const matches = await own<OwnPaperMatches>("/paper-check", {
      method: "POST",
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      body: { storeId: numberOrNull(storeId), codes: pending.map((row) => row.code) },
    });
    if (controller.signal.aborted) return;
    if (matches.length !== pending.length) throw new Error("incomplete");
    let index = 0;
    const checked = rows.map((row) => {
      if (row.result.status !== "waiting") return row;
      const result = matches[index++];
      if (!result) throw new Error("missing match");
      return { ...row, result };
    });
    update(countOnce(checked));
  } catch (error) {
    if (controller.signal.aborted) return;
    const status = error instanceof RequestError ? error.status : 0;
    stop(
      status === 401 || status === 403
        ? "تعذّر التحقق من صلاحية الدخول. حدّث الصفحة ثم أعد المحاولة."
        : status === 429
          ? "توقفت المطابقة لكثرة الطلبات. انتظر قليلاً ثم أعد المحاولة."
          : "تعذّرت مطابقة القائمة. تأكد من الاتصال وأعد المحاولة.",
    );
  }
}
