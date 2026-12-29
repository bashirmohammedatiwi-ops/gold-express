/** صف طلب المبلغ: ما ينتظر، وما خُفّض قبله، ومن يوافق عليه. من يكتبه أقفل الشحنة قبله */
import { backText, type CutsBefore, formatMoney, limitPassed, memberCan } from "@dahab/shared";
import { and, desc, eq, gte, ne, type SQL, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { amountRequests, merchantMembers } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { type Member, worksIn } from "../../lib/member.ts";
import { TODAY } from "../../lib/today.ts";
import { IS_WORKER, loadWorker } from "../merchant-team/places.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { comesBackOf } from "./comes-back.ts";

export type AmountRow = typeof amountRequests.$inferSelect;

export const IS_WAITING_AMOUNT = eq(amountRequests.status, "waiting");
/** كل ما خُفّض على الشحنة، من أي شخص وبأي طريق */
export const cutsOn = (tx: Tx, shipmentId: number): Promise<number> =>
  sumOfCuts(tx, eq(amountRequests.shipmentId, shipmentId));
const cutsToday = (tx: Tx, memberId: number): Promise<number> =>
  sumOfCuts(
    tx,
    and(eq(amountRequests.answeredByMember, memberId), gte(amountRequests.answeredAt, TODAY)),
  );
async function sumOfCuts(tx: Tx, where: SQL | undefined): Promise<number> {
  const cut = sql`${amountRequests.before} - ${amountRequests.after}`;
  const [found] = await elevated(tx, () =>
    tx
      .select({ total: sql`coalesce(sum(${cut}), 0)`.mapWith(Number) })
      .from(amountRequests)
      .where(
        and(
          eq(amountRequests.status, "approved"),
          // ما رجع إلى التاجر ليس تخفيضاً
          eq(amountRequests.kind, "amount"),
          sql`${cut} > 0`,
          where,
        ),
      ),
  );
  return onlyRow(found ? [found] : []).total;
}
export const cutsBefore = async (
  tx: Tx,
  shipmentId: number,
  memberId: number,
): Promise<CutsBefore> => ({
  onShipment: await cutsOn(tx, shipmentId),
  today: await cutsToday(tx, memberId),
});

/** ما يريده الزبون، بكلام يقرؤه من يوافق */
export function wishOf(
  request: Pick<AmountRow, "kind" | "before" | "after" | "backPieces" | "backWhat">,
): string {
  const { before, after } = request;
  const pays =
    before === after
      ? `يدفع ${formatMoney(after)}`
      : `يدفع ${formatMoney(after)} بدل ${formatMoney(before)}`;
  const back = comesBackOf(request);
  if (!back) return pays;
  return `${back.kind === "swap" ? "يبدّلها" : "يأخذ قسماً منها"} و${pays}، ويرجع ${backText(back)}`;
}

/** انتهت مهلته، ولم تمر عليه المهمة بعد */
export const isLate = ({ status, dueAt }: Pick<AmountRow, "status" | "dueAt">): boolean =>
  status === "waiting" && dueAt !== null && dueAt < new Date();

/** يقفله. ما انتهت مهلته لا ينتظر */
export async function waitingAmountOf(tx: Tx, shipmentId: number): Promise<AmountRow | null> {
  const [row] = await elevated(tx, () =>
    tx
      .select()
      .from(amountRequests)
      .where(and(eq(amountRequests.shipmentId, shipmentId), IS_WAITING_AMOUNT))
      .for("update"),
  );
  if (!row || !isLate(row)) return row ?? null;
  await endAmount(tx, row.id, { status: "expired" });
  return null;
}

export async function lastAmountOf(tx: Tx, shipmentId: number): Promise<AmountRow | null> {
  const [row] = await tx
    .select()
    .from(amountRequests)
    .where(eq(amountRequests.shipmentId, shipmentId))
    .orderBy(desc(amountRequests.id))
    .limit(1);
  return row ?? null;
}

/** وافق التاجر على ما طُلب عند الزبون، وهو مبلغها الآن */
export async function standingApproval(tx: Tx, row: ShipmentRow): Promise<AmountRow | null> {
  const last = await lastAmountOf(tx, row.id);
  return last?.status === "approved" && last.after === row.codAmount ? last : null;
}

/** طلبه أحدنا للزبون ووافق التاجر، فالزبون ينتظر عودتنا. ما وُوفق عليه بعد ما في الهاتف لم يعرفه المندوب */
export async function isPromised(tx: Tx, row: ShipmentRow, knownAt?: Date): Promise<boolean> {
  const approved = await standingApproval(tx, row);
  if (!approved?.askedBy || !approved.answeredAt) return false;
  return !knownAt || approved.answeredAt <= knownAt;
}

/** ما زال ينتظر الآن، وإلا فخطأ يقول من سبق أو ماذا حدث */
export async function assertWaiting(tx: Tx, { id }: Pick<AmountRow, "id">): Promise<AmountRow> {
  const row = onlyRow(
    await elevated(tx, () =>
      tx.select().from(amountRequests).where(eq(amountRequests.id, id)).for("update"),
    ),
  );
  if (row.status === "waiting" && !isLate(row)) return row;
  throw new AppError(409, "already_answered", endedText(row));
}
function endedText({ status, answeredByName, after }: AmountRow): string {
  switch (status) {
    case "approved":
      return `سبقك ${answeredByName}، ووافق على ${formatMoney(after)}`;
    case "refused":
      return `سبقك ${answeredByName}، ورفض تغيير المبلغ`;
    case "replaced":
      return "طُلب مبلغ آخر بعده";
    case "dropped":
      return "انتهت الشحنة قبل الرد";
    default:
      return "انتهت مهلة الرد، وبقي المبلغ كما هو";
  }
}

export const endAmount = (
  tx: Tx,
  id: number,
  values: Partial<typeof amountRequests.$inferInsert> & Pick<AmountRow, "status">,
) => elevated(tx, () => tx.update(amountRequests).set(values).where(eq(amountRequests.id, id)));

/** هل في المتجر من يوافق على هذا التخفيض غير صاحب الحساب؟ إذا لا، يذهب إليه فوراً */
export const hasApprover = (tx: Tx, row: ShipmentRow, cut: number): Promise<boolean> =>
  elevated(tx, async () => {
    const team = await tx
      .select({ id: merchantMembers.id })
      .from(merchantMembers)
      .where(
        and(
          eq(merchantMembers.merchantId, row.merchantId),
          ne(merchantMembers.job, "owner"),
          IS_WORKER,
          sql`'amount.approve' = any (${merchantMembers.powers})`,
        ),
      );
    for (const { id } of team) {
      const member = await loadWorker(tx, id);
      if (!member || !sees(member, row)) continue;
      if (!limitPassed(member, await cutsBefore(tx, row.id, id), cut)) return true;
    }
    return false;
  });

/** كشرط shipmentsOfMember، لشحنة مقروءة */
const sees = (member: Member, { storeId, createdByMember, governorate }: ShipmentRow): boolean =>
  memberCan(member, "shipments.read") &&
  (!member.onlyOwn || createdByMember === member.id) &&
  worksIn(member, governorate) &&
  (member.allStores ||
    (storeId === null ? member.storeIds.length === 0 : member.storeIds.includes(storeId)));

/** وصل الطلب نفسه قبلها، من الشخص نفسه */
export async function wasAmountAsked(
  tx: Tx,
  by: { askedBy: string } | { askedByMember: number },
  { id }: ShipmentRow,
  requestId: string,
): Promise<boolean> {
  const [before] = await elevated(tx, () =>
    tx.select().from(amountRequests).where(eq(amountRequests.requestId, requestId)),
  );
  if (!before) return false;
  const isSame =
    "askedBy" in by ? before.askedBy === by.askedBy : before.askedByMember === by.askedByMember;
  if (isSame && before.shipmentId === id) return true;
  throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
}
