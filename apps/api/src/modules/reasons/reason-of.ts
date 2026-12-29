/** أي سبب من قائمة الإدارة قُصد: برقمه، أو بمعناه وحده من تطبيق قديم أو نظام مربوط */
import { FAILURE_REASONS, type FailureReason, type ReasonKind, reasonText } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Tx } from "../../db/client.ts";
import { reasons } from "../../db/schema/index.ts";

const parents = alias(reasons, "parents");

/** ما يُكتب على الشحنة. النص كما هو الآن، فلا يتغير ما حدث إذا سُمّي السبب باسم آخر */
export interface GivenReason {
  failureReason: FailureReason | null;
  reasonId: number | null;
  reasonText: string | null;
}
export const NO_REASON = {
  failureReason: null,
  reasonId: null,
  reasonText: null,
} as const satisfies GivenReason;

/** سبب أُخفي بعد أن حمله الهاتف يُقبل. ورقم لا يطابق معناه يُترك، ويبقى المعنى */
export async function reasonOf(
  tx: Tx,
  kind: ReasonKind,
  code: FailureReason | null,
  id?: number,
): Promise<GivenReason> {
  const read = tx
    .select({ id: reasons.id, code: reasons.code, label: reasons.label, main: parents.label })
    .from(reasons)
    .leftJoin(parents, eq(parents.id, reasons.parentId));
  const [chosen] =
    id === undefined ? [] : await read.where(and(eq(reasons.id, id), eq(reasons.kind, kind)));
  const isMeant = chosen?.code === code;
  const [found] =
    isMeant || code === null
      ? [isMeant ? chosen : undefined]
      : await read.where(and(eq(reasons.code, code), eq(reasons.isBuiltIn, true)));
  if (!found) {
    return { ...NO_REASON, failureReason: code, reasonText: code && FAILURE_REASONS[code] };
  }
  const { label, main } = found;
  return {
    failureReason: code,
    reasonId: found.id,
    reasonText: main === null ? label : reasonText(main, label),
  };
}
