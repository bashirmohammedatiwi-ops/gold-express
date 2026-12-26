/** المبلغ كما يراه فريق التاجر: ما ينتظر رده، وأين وصل ما طلبه */
import {
  AMOUNT_REASONS,
  backText,
  formatMoney,
  formatNumber,
  limitPassed,
  memberCan,
  type OwnAmount,
  type OwnAmountAsk,
} from "@dahab/shared";
import { and, asc, eq, gt, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { amountRequests, shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { ownerOf } from "../merchant-team/owner-account.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import {
  type AmountRow,
  cutsBefore,
  IS_WAITING_AMOUNT,
  isLate,
  lastAmountOf,
  wishOf,
} from "./amount-file.ts";
import { amountStopped } from "./amount-writer.ts";
import { comesBackOf } from "./comes-back.ts";

const isOwner = (member: Member): boolean => member.job === "owner";

const IS_IN_TIME = or(isNull(amountRequests.dueAt), gt(amountRequests.dueAt, sql`now()`));
/** ينتظر رد هذا الموظف الآن. صاحب الحساب يصله بعد من يعمل عنده، أو إذا تجاوز حدهم */
export const awaitsAnswerOf = (member: Member): SQL | undefined =>
  memberCan(member, "amount.approve")
    ? and(
        IS_WAITING_AMOUNT,
        IS_IN_TIME,
        isOwner(member)
          ? lte(amountRequests.ownerFrom, sql`now()`)
          : eq(amountRequests.ownerOnly, false),
      )
    : sql`false`;

/** لشرط في قائمة شحنات التاجر */
export const needsAmountAnswer = (member: Member): SQL => sql`exists (
  select 1 from ${amountRequests} where ${amountRequests.shipmentId} = ${shipments.id}
    and ${awaitsAnswerOf(member)})`;

/** لماذا لا يوافق عليه هذا الموظف وحده. null إذا كان ضمن حده */
export async function overLimit(
  tx: Tx,
  member: Member,
  { shipmentId, before, after, kind }: Pick<AmountRow, "shipmentId" | "before" | "after" | "kind">,
): Promise<string | null> {
  // ما يرجع إليه ليس تخفيضاً
  if (isOwner(member) || kind !== "amount") return null;
  const cut = before - after;
  const done = await cutsBefore(tx, shipmentId, member.id);
  switch (limitPassed(member, done, cut)) {
    case "shipment":
      return done.onShipment > 0
        ? `مع التخفيض السابق يصير ${formatNumber(done.onShipment + cut)}، وحدك ${formatNumber(member.discountPerShipment)}`
        : `التخفيض ${formatNumber(cut)}، وحدك ${formatNumber(member.discountPerShipment)}`;
    case "day":
      return `خفّضت اليوم ${formatNumber(done.today)}، وحدك في اليوم ${formatNumber(member.discountPerDay)}`;
    case null:
      return null;
  }
}

async function toAsk(
  tx: Tx,
  member: Member,
  row: ShipmentRow,
  request: AmountRow,
): Promise<OwnAmountAsk> {
  const { id, before, after, kind, askedAt, dueAt } = request;
  const back = comesBackOf(request);
  const seesFee = memberCan(member, "fee.read") && row.fee !== null;
  return {
    ...{ id, before, after, kind, back: back && backText(back) },
    number: row.number,
    recipientName: row.recipientName,
    description: row.description,
    net: seesFee ? after - (row.fee ?? 0) : null,
    text: whoAsks(row, request),
    askedAt: askedAt.toISOString(),
    dueAt: dueAt?.toISOString() ?? null,
    overLimit: await overLimit(tx, member, request),
    ownerName: (await ownerOf(tx, member.merchantId)).name,
  };
}
const WISHES: Record<AmountRow["kind"], string | null> = {
  amount: null,
  partial: "يأخذ قسماً منها",
  swap: "يريد تبديلها",
};
function whoAsks(
  row: ShipmentRow,
  { askedBy, askedByName, kind, reason, note }: AmountRow,
): string {
  const who = !askedBy
    ? `يطلبه ${askedByName} من فريقك`
    : askedBy === row.holderUserId
      ? `المندوب ${askedByName} عند الزبون الآن`
      : "كلّمنا الزبون";
  return [who, WISHES[kind], reason && AMOUNT_REASONS[reason], note].filter(Boolean).join("، ");
}

/** ما يُعرض منها في الرئيسية. ما زاد يصل من قائمة ما يحتاجه */
const MOST_SHOWN = 20;
export async function asksWaitingFor(tx: Tx, member: Member): Promise<OwnAmountAsk[]> {
  const rows = await tx
    .select({ request: amountRequests, row: shipments })
    .from(amountRequests)
    .innerJoin(shipments, eq(shipments.id, amountRequests.shipmentId))
    .where(and(awaitsAnswerOf(member), shipmentsOfMember(member)))
    .orderBy(asc(amountRequests.id))
    .limit(MOST_SHOWN);
  const asks: OwnAmountAsk[] = [];
  for (const { row, request } of rows) asks.push(await toAsk(tx, member, row, request));
  return asks;
}

export const mayAskAmount = (member: Member): boolean =>
  memberCan(member, "amount.approve") || memberCan(member, "changes.request");

export async function ownAmountOf(tx: Tx, member: Member, row: ShipmentRow): Promise<OwnAmount> {
  const last = await lastAmountOf(tx, row.id);
  const isWaiting = last?.status === "waiting" && !isLate(last);
  // من ملف الشحنة يجيب صاحب الحساب قبل أن يصله التنبيه
  const answers =
    isWaiting && memberCan(member, "amount.approve") && (isOwner(member) || !last.ownerOnly);
  return {
    mayAsk: mayAskAmount(member) && row.status !== "new" && !(await amountStopped(tx, row)),
    ask: answers ? await toAsk(tx, member, row, last) : null,
    ...(last ? stateOf(member, last, isWaiting) : { text: null, tone: "plain" }),
  };
}

function stateOf(
  member: Member,
  request: AmountRow,
  isWaiting: boolean,
): Pick<OwnAmount, "text" | "tone"> {
  const { status, before, after, way, answeredByName } = request;
  const back = comesBackOf(request);
  if (isWaiting) {
    const what = back ? `: ${wishOf(request)}` : ` على ${formatMoney(after)}`;
    return { text: `ينتظر الموافقة${what}`, tone: "waiting" };
  }
  switch (status) {
    case "approved": {
      const who =
        way !== "rule"
          ? `وافق عليه ${answeredByName}`
          : isOwner(member)
            ? "وافقنا عليه عنك حسب قاعدتك"
            : "وافق عليه المتجر مسبقاً";
      return {
        text: [`كان ${formatMoney(before)}، و${who}`, back && `يرجع إليك ${backText(back)}`]
          .filter(Boolean)
          .join(". "),
        tone: "plain",
      };
    }
    case "refused":
      return {
        text: back
          ? `رفض ${answeredByName} أن يرجع إليك شيء منها`
          : `رفض ${answeredByName} أن يصير ${formatMoney(after)}`,
        tone: "plain",
      };
    case "waiting":
    case "expired":
      return { text: `لم يرد أحد على طلب ${formatMoney(after)}، فبقي كما هو`, tone: "bad" };
    default:
      return { text: null, tone: "plain" };
  }
}
