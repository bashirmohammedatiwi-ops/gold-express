/**
 * سلّمت الشركة قسماً منها بمبلغ أقل. جواب التاجر واحد من اثنين: وافق فيُسجل القسم، أو رفض فتُفتح
 * قضية بيننا وبينها وتقرر الإدارة من يدفع الفرق. وحتى يُعرف، لا خبر ولا مسح يغيّر الشحنة.
 */
import { type CarrierMeaning, formatMoney } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { agreedBack } from "../amounts/comes-back.ts";
import { type CaseRow, closeCase, openCase } from "../cases/case-file.ts";
import { openCasesOf } from "../cases/shipment-cases.ts";
import { closeFollowUp, openFollowUpOf } from "../follow-ups/follow-up-file.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { carrierOf, type ParcelRow, parcelOf, saveParcel } from "./carrier-file.ts";
import { lineOf } from "./carrier-money.ts";
import { judgeLine } from "./carrier-verdict.ts";

export type PartVerdict = "carrier_bears" | "company_bears" | "not_delivered";
export const isPartVerdict = (decision: string): decision is PartVerdict =>
  decision === "carrier_bears" || decision === "company_bears" || decision === "not_delivered";

/** مبلغها تغيّر بعد فتح قضيتها: وافق التاجر على أقل منه، بقطع ترجع أو بلا قطع */
const hasAgreed = (
  { codAmount }: ShipmentRow,
  { value }: CaseRow,
  { refusedCash }: ParcelRow,
): boolean => codAmount !== (value ?? 0) + (refusedCash ?? 0);

const openPartCase = async (tx: Tx, shipmentId: number): Promise<CaseRow | null> =>
  (await openCasesOf(tx, shipmentId, ["carrier_partial"]))[0] ?? null;

export const isAskingMerchant = async (tx: Tx, shipmentId: number): Promise<boolean> =>
  (await openFollowUpOf(tx, shipmentId))?.kind === "carrier_partial";

/** لماذا لا تتحرك الآن. null إذا لا قسم منها ينتظر جواباً */
export async function whyPartWaits(tx: Tx, shipmentId: number): Promise<string | null> {
  const open = await openPartCase(tx, shipmentId);
  if (open) return `لها قضية مفتوحة رقمها ${open.id}: سلّمت الشركة قسماً منها. القرار للإدارة العامة`;
  if (!(await isAskingMerchant(tx, shipmentId))) return null;
  return "قالت الشركة إنها سلّمت قسماً منها. اسألوا التاجر أولاً";
}

export const holdShipment = (tx: Tx, id: number): Promise<ShipmentRow> =>
  elevated(tx, async () =>
    onlyRow(await tx.select().from(shipments).where(eq(shipments.id, id)).for(SHIPMENT_LOCK)),
  );

/** ما لا يحدث لها والقسم ينتظر جوابه */
const MOVES_IT: readonly ShipmentHappening["type"][] = [
  "back_to_warehouse",
  "confirm_return",
  "fail_attempt",
  "postpone",
  "set_date",
  "start_visit",
  "report_missing",
  "declare_lost",
];
export async function assertPartSettled(
  tx: Tx,
  { type, after }: Pick<ShipmentHappening, "type" | "after">,
): Promise<void> {
  if (!MOVES_IT.includes(type)) return;
  const why = await whyPartWaits(tx, after.id);
  if (why) throw new AppError(409, "part_waits", why);
}

/**
 * سأل موظف الشركة فقالت غير ما قالته أولاً. يُكتب ما تغير، وتنتهي المهمة. القضية لا ينهيها موظف
 * بقوله «سُلّمت كلها»: قرارها للإدارة، إلا إذا وافق التاجر على ما قُبض.
 */
export async function correctPart(
  tx: Tx,
  actor: Actor,
  shipmentId: number,
  { meaning, note }: { meaning: CarrierMeaning; note: string | null },
): Promise<void> {
  if (meaning === "partial") return;
  if (meaning === "delivered") return assertNotInCase(tx, shipmentId);
  if (!(await isAskingMerchant(tx, shipmentId))) return;
  if (!note) {
    throw invalidField("note", "قالت من قبل إنها سلّمت قسماً منها. اكتب ما تغير ومن قاله");
  }
  await closeFollowUp(tx, shipmentId, "stopped", actor.id, ["carrier_partial"]);
}

async function assertNotInCase(tx: Tx, shipmentId: number): Promise<void> {
  const open = await openPartCase(tx, shipmentId);
  if (!open) return;
  const row = await holdShipment(tx, shipmentId);
  if (hasAgreed(row, open, await heldParcel(tx, row))) return;
  throw new AppError(409, "part_waits", (await whyPartWaits(tx, shipmentId)) ?? "");
}

/** رفض التاجر المبلغ الأقل: تنتهي مهمة المتابعة بقضية عند الإدارة العامة */
export async function openPartRefusal(
  tx: Tx,
  actor: Actor,
  row: ShipmentRow,
  { cash, note }: { cash: number; note: string },
): Promise<void> {
  if (!(await isAskingMerchant(tx, row.id))) {
    throw new AppError(409, "nothing_partial", "لا مبلغ أقل ينتظر جواب التاجر في هذه الشحنة");
  }
  const parcel = await heldParcel(tx, row);
  if (cash >= row.codAmount) {
    throw invalidField("cash", `أقل من مبلغها ${formatMoney(row.codAmount)}`);
  }
  if (await agreedBack(tx, row.id)) throw merchantAgreed();
  const { name } = await carrierOf(tx, parcel.carrierId);
  await saveParcel(tx, parcel.id, { refusedCash: cash });
  await openCase(tx, {
    kind: "carrier_partial",
    branchId: row.currentBranchId,
    ...{ shipmentId: row.id, merchantId: row.merchantId },
    holder: { id: null, name },
    value: row.codAmount - cash,
    note: `قبضت ${name} ${formatMoney(cash)} من ${formatMoney(row.codAmount)}. ${note}`,
    actor,
  });
  await closeFollowUp(tx, row.id, "case", actor.id, ["carrier_partial"]);
}

/**
 * قرار الإدارة. عليها أو علينا: تُسجل سُلّمت كلها، فيأخذ التاجر حقه كاملاً، ولا يرجع منها شيء لأن ثمن
 * القطع الباقية دُفع. ولم يُسلَّم منها شيء: تبقى بعهدة الشركة كما كانت.
 */
export async function decidePart(
  tx: Tx,
  operations: OperationsService,
  actor: Actor,
  about: { file: CaseRow; verdict: PartVerdict; note: string },
): Promise<void> {
  const { file, verdict, note } = about;
  if (file.shipmentId === null) throw new Error(`case ${file.id} is about no shipment`);
  const row = await holdShipment(tx, file.shipmentId);
  const parcel = await heldParcel(tx, row);
  const said = parcel.refusedCash;
  if (said === null) throw new Error(`${row.number} has no refused amount`);
  if (verdict !== "not_delivered" && hasAgreed(row, file, parcel)) throw merchantAgreed();
  // تُغلق قبل أن تتحرك الشحنة، وإلا منعتها
  const outcome = verdict === "not_delivered" ? "not_proven" : verdict;
  await closeCase(tx, file, { outcome, actor, note });
  if (verdict === "not_delivered") return void (await saveParcel(tx, parcel.id, NOT_REFUSED));
  const signer = { id: actor.id, fullName: actor.fullName };
  const after = await operations.carrierSaid(
    ...[tx, signer, row],
    { type: "deliver", agreed: null },
    { note, happenedAt: null },
  );
  const line = await lineOf(tx, row.id, "delivery");
  if (!line) throw new Error(`${row.number} was delivered and owes nothing`);
  const carrier = await carrierOf(tx, parcel.carrierId);
  const isTheirs = verdict === "company_bears";
  await judgeLine(tx, actor, { row: after, line, carrier }, { said, isTheirs, note });
}
const NOT_REFUSED = { refusedCash: null } as const;

/** وافق التاجر بعد أن رفض، أو قالت الشركة إنها قبضت مبلغها كله: لا فرق يُقرر */
export async function endPartRefusal(
  tx: Tx,
  { after, actor }: ShipmentHappening,
  parcel: ParcelRow,
): Promise<void> {
  const open = await openPartCase(tx, after.id);
  if (!open) return;
  const cash = formatMoney(after.codAmount);
  const note = hasAgreed(after, open, parcel)
    ? `سُلّمت بمبلغ ${cash} بموافقة التاجر`
    : `قالت الشركة إنها سلّمتها كلها وقبضت ${cash}`;
  await saveParcel(tx, parcel.id, NOT_REFUSED);
  await closeCase(tx, open, { outcome: "solved", actor, note });
}

/** قرارها أخذ خبرها هذا بحسابه: تكرره بعده، أو تقول إنها ترجع قطعاً دفعت ثمنها */
export const isDecidedPart = (
  { status, refusedCash }: ParcelRow,
  meaning: CarrierMeaning,
  amount: number | null,
): boolean =>
  status === "ended" &&
  refusedCash !== null &&
  (meaning === "returning" ||
    meaning === "returned" ||
    (meaning === "partial" && (amount === null || amount === refusedCash)));

const merchantAgreed = () =>
  new AppError(
    409,
    "merchant_agreed",
    "وافق التاجر على المبلغ الأقل. سجّلوا في ملف الشركة ما سُلّم: قسم منها أو كلها",
  );

async function heldParcel(tx: Tx, { id, status }: ShipmentRow): Promise<ParcelRow> {
  const parcel = await parcelOf(tx, id);
  if (parcel?.status !== "held" || status !== "out_for_delivery") {
    throw new AppError(409, "not_with_carrier", "لم تعد الشحنة بعهدة شركة التوصيل");
  }
  return parcel;
}
