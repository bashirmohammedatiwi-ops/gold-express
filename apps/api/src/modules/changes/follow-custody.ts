/** التغيير يتبع الشحنة: لا تخرج ولا تُسجل نتيجتها قبل جوابه، وينتقل السؤال مع من استلمها */
import type { OPEN_CHANGES } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { currentValue } from "./change-facts.ts";
import {
  type ChangeRow,
  changeText,
  custodyOf,
  endChange,
  isField,
  openChangesOf,
  saveChange,
} from "./change-file.ts";

export async function followCustody(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, before, after, knownAt } = happening;
  if (type === "create" || type === "change") return;
  const open = await openChangesOf(tx, after.id);
  if (open.length === 0) return;
  if (type === "edit") return correct(tx, open, happening);
  switch (type) {
    case "go_out":
      refuseWith(open);
      return;
    case "start_visit":
    case "fail_attempt":
    case "deliver":
      refuseWith(unanswered(open, knownAt));
      return type === "deliver" ? drop(tx, open) : undefined;
    case "postpone":
      refuseWith(unanswered(open, knownAt));
      return drop(tx, open.filter(isDate));
    case "set_date":
      return drop(tx, open.filter(isDate));
    case "force_deliver":
    case "cancel":
    case "confirm_return":
    case "return_to_merchant":
    case "declare_lost":
      return drop(tx, open);
    default: {
      if (before && !hasMoved(before, after)) return;
      const { dueAt, ...place } = await custodyOf(tx, after);
      for (const { id, status } of open) {
        // ما تعذر ينتظر صاحبه أينما كانت
        await saveChange(tx, id, status === "waiting" ? { ...place, dueAt, lateAt: null } : place);
      }
    }
  }
}

type Row = ShipmentHappening["after"];
const hasMoved = (before: Row, after: Row): boolean =>
  before.status !== after.status ||
  before.holderUserId !== after.holderUserId ||
  before.currentBranchId !== after.currentBranchId;

const isDate = ({ kind }: ChangeRow): boolean => kind === "date";

/** صحح موظفنا الحقل نفسه بعد التغيير، فقيمته هي الأخيرة ولا يعود عنها أحد */
async function correct(
  tx: Tx,
  open: ChangeRow[],
  { before, after }: ShipmentHappening,
): Promise<void> {
  for (const { id, kind, status } of open) {
    const isSame = before !== null && currentValue(kind, before) === currentValue(kind, after);
    if (status !== "asked" && isField(kind) && !isSame) await endChange(tx, id, "replaced");
  }
}

async function drop(tx: Tx, changes: ChangeRow[]): Promise<void> {
  for (const { id } of changes) await endChange(tx, id, "dropped");
}

/** ما ينتظر جوابه قبل النتيجة. ما طُلب وهاتفه بلا إنترنت لم يصله، فلا يُطالَب به */
const unanswered = (open: ChangeRow[], knownAt: Date | undefined): ChangeRow[] =>
  open.filter(({ status, askedAt }) => status === "waiting" && (!knownAt || askedAt <= knownAt));

const REFUSALS = {
  asked: ["change_asked", "تنتظر قرار المتابعة"],
  waiting: ["change_waiting", "فيها تغيير لم تؤكده"],
  stuck: ["change_stuck", "تنتظر جواب صاحبها"],
} as const satisfies Record<(typeof OPEN_CHANGES)[number], [string, string]>;
function refuseWith([first]: ChangeRow[]): void {
  if (!first) return;
  const [code, why] = REFUSALS[first.status as (typeof OPEN_CHANGES)[number]];
  throw new AppError(409, code, `${why}. ${changeText(first)}`);
}
