import {
  counted,
  type FailureReason,
  mayActAlone,
  REASON_ACTIONS,
  type Reason,
  reasonText,
} from "@dahab/shared";

/** ما له طريق ثابت، فلا يختار أحد ما يحدث بعده */
const ALWAYS: Partial<Record<FailureReason, string>> = {
  damaged_or_missing: "تُصوَّر وتُفتح لها قضية",
  wrong_content: "تُصوَّر وتُفتح لها قضية",
  stopped_by_merchant: "تعود إلى التاجر بلا اتصال",
  no_code: "نتفق مع الزبون على موعد، ولا تُحسب زيارة",
};

/** ماذا بعد أن يختاره المندوب، بجملة */
export function whatFollows(reason: Reason): string {
  const { code, action, waitHours, times } = reason;
  if (code === null) return "تخرج من جديد في موعدها";
  if (!mayActAlone(code)) return ALWAYS[code] ?? "";
  if (action !== "retry") return REASON_ACTIONS[action];
  const wait = waitHours === 0 ? "حالاً" : `بعد ${counted(waitHours, "hour", "object")} من الدوام`;
  return `تُعاد المحاولة ${wait}. وبعد ${counted(times, "time", "object")} يتصل الموظف`;
}

/** السبب ثم تفصيله. ما أُخفي يبقى إذا كان مختاراً في بحث محفوظ */
export function reasonChoices(all: readonly Reason[]): { id: number; name: string }[] {
  return all
    .filter((r) => r.kind === "failure" && r.parentId === null)
    .flatMap((main) => [
      { id: main.id, name: main.label },
      ...all
        .filter((r) => r.parentId === main.id)
        .map((r) => ({ id: r.id, name: reasonText(main.label, r.label) })),
    ]);
}
