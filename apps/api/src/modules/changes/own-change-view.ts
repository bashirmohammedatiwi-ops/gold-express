/** التغييرات كما يراها التاجر: أين وصل ما طلبه، وما يستطيع طلبه الآن */
import {
  ASKED_KINDS,
  CHANGE_TROUBLES,
  type ChangePlace,
  changeTrouble,
  changeWay,
  mayAskChange,
  memberCan,
  OPEN_CHANGES,
  type OwnChange,
  type OwnShipment,
} from "@dahab/shared";
import { desc, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipmentChanges } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { situationOf } from "./change-facts.ts";
import { type ChangeRow, isField } from "./change-file.ts";

const isOpen = ({ status }: ChangeRow): boolean =>
  (OPEN_CHANGES as readonly ChangeRow["status"][]).includes(status);

/** يتراجع عنه قبل أن يعمل به أحد. الموعد والإيقاف بعد تنفيذهما تغيير جديد لا تراجع */
export const mayWithdraw = (member: Member, change: ChangeRow): boolean =>
  change.asker === "merchant" &&
  // المبلغ رجوعه مبلغ جديد بموافقته
  change.kind !== "amount" &&
  mayAskChange(member, change.kind) &&
  isOpen(change) &&
  (!change.byOwner || member.job === "owner") &&
  (change.status === "asked" || isField(change.kind));

const CONFIRMERS: Record<ChangePlace, (holder: string | null) => string> = {
  merchant: () => "مندوب الاستلام",
  store: () => "الفرع",
  courier: (holder) => (holder ? `المندوب ${holder}` : "المندوب"),
  road: () => "الفرع عند وصولها",
};

/** null لما انتهى بلا خبر ينفع التاجر */
function stateOf(
  change: ChangeRow,
  { holderName }: ShipmentRow,
): Pick<OwnChange, "text" | "tone"> | null {
  const { status, place, trouble, decisionNote } = change;
  const why = trouble && CHANGE_TROUBLES[trouble].label;
  switch (status) {
    case "asked":
      return { text: "عند موظف المتابعة ليقرره", tone: "waiting" };
    case "waiting":
      if (trouble) return { text: "يتأخر تأكيده، نتحقق من مكان الشحنة", tone: "waiting" };
      return { text: `ينتظر تأكيد ${CONFIRMERS[place](holderName)}`, tone: "waiting" };
    case "stuck":
      return {
        text:
          trouble && changeTrouble(trouble).next === "case"
            ? `تعذر التغيير: ${why}. نحقق في الأمر`
            : `تعذر التغيير: ${why}. توقفت الزيارة حتى تصحح أو تجيب`,
        tone: "bad",
      };
    case "kept_old":
      return { text: `تعذر التغيير: ${why}. بقيت القيمة القديمة`, tone: "bad" };
    case "refused":
      return { text: `لم يُقبل التغيير: ${decisionNote}`, tone: "bad" };
    default:
      return null;
  }
}

type View = Pick<OwnShipment, "changes" | "options" | "dates">;

export async function ownChangesOf(
  tx: Tx,
  member: Member,
  row: ShipmentRow,
  mayEdit: boolean,
): Promise<View> {
  const rows = await tx
    .selectDistinctOn([shipmentChanges.kind])
    .from(shipmentChanges)
    .where(eq(shipmentChanges.shipmentId, row.id))
    // آخر تغيير من كل نوع. ما قبله استُبدل أو انتهى
    .orderBy(shipmentChanges.kind, desc(shipmentChanges.id));
  const changes = rows.flatMap((change): OwnChange[] => {
    const state = stateOf(change, row);
    const { id, kind, before, after } = change;
    return state
      ? [{ id, kind, before, after, ...state, mayWithdraw: mayWithdraw(member, change) }]
      : [];
  });
  const asks = !mayEdit && memberCan(member, "changes.request");
  // تُقرأ قواعد الفرع والقضايا، وليست للتاجر
  const { facts, dateFrom } = await elevated(tx, () => situationOf(tx, row));
  return {
    changes,
    options: asks
      ? ASKED_KINDS.filter((kind) => mayAskChange(member, kind)).map((kind) => ({
          kind,
          ...changeWay(kind, facts),
        }))
      : [],
    dates: { from: dateFrom, until: facts.dateUntil },
  };
}
