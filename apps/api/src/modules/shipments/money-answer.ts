/** جواب «أين مالها؟» في صفحة الشحنة: مكانه، ومستنداته، وما يحق لمن يسأل أن يفتحه منها */
import { can, type MoneyPaper, type MoneyPlace, type ShipmentMoney } from "@dahab/shared";
import { and, eq, inArray, isNotNull, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import {
  carrierSettlements,
  cases,
  cashClosings,
  cashTransfers,
  deliveryMoney,
  merchantDues,
  merchants,
  payouts,
  shipments,
  users,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { colleaguesInScope } from "../../lib/covers.ts";
import { branchNameOf, IS_DELIVERED } from "../../lib/scope.ts";
import { WITH_CUSTOMER } from "./money-place.ts";

type Paper = ShipmentMoney["papers"][number];
/** byId هنا من عمله دائماً، وفي الجواب لمن يفتح ملفه وحده */
interface Step extends Omit<Paper, "at" | "opens"> {
  at: Date;
}

const PAPERS = { cashClosings, cashTransfers, carrierSettlements, payouts, cases };
const TABLES: Record<MoneyPaper, (typeof PAPERS)[keyof typeof PAPERS]> = {
  closing: cashClosings,
  settlement: carrierSettlements,
  remit: cashTransfers,
  case: cases,
  payout: payouts,
};

const nameOf = (table: typeof users | typeof merchants, name: SQL, id: SQL) =>
  sql<string | null>`(select ${name} from ${table} where id = ${id})`;

/** بصلاحية النظام: من يرى الشحنة يعرف أين مالها ومن استلمه، ولو لم يكن ممن يفتح الإقفال */
const factsOf = (tx: Tx, shipmentId: number) =>
  tx
    .select({
      isWithCustomer: sql<boolean>`${WITH_CUSTOMER}`,
      place: deliveryMoney.place,
      due: deliveryMoney.due,
      cashAt: deliveryMoney.cashAt,
      paidAt: deliveryMoney.paidAt,
      deliveredAt: merchantDues.at,
      courier: nameOf(users, sql`full_name`, sql`${merchantDues.courierId}`),
      carrier: nameOf(merchants, sql`name`, sql`${merchantDues.carrierId}`),
      branchName: branchNameOf(merchantDues.branchId),
      payingBranchName: branchNameOf(merchants.branchId),
      closing: cashClosings,
      settlement: carrierSettlements,
      remit: cashTransfers,
      case: cases,
      payout: payouts,
    })
    .from(shipments)
    .leftJoin(deliveryMoney, and(eq(deliveryMoney.shipmentId, shipments.id), IS_DELIVERED))
    .leftJoin(merchantDues, eq(merchantDues.id, deliveryMoney.id))
    .leftJoin(merchants, eq(merchants.id, merchantDues.merchantId))
    .leftJoin(cashClosings, eq(cashClosings.id, merchantDues.closingId))
    .leftJoin(
      carrierSettlements,
      and(eq(carrierSettlements.id, merchantDues.settlementId), isNotNull(merchantDues.carrierId)),
    )
    .leftJoin(cashTransfers, eq(cashTransfers.id, deliveryMoney.remitId))
    .leftJoin(cases, eq(cases.id, merchantDues.heldByCaseId))
    .leftJoin(payouts, eq(payouts.id, merchantDues.payoutId))
    .where(eq(shipments.id, shipmentId));
type Facts = Awaited<ReturnType<typeof factsOf>>[number];

function stepsOf({ closing, settlement, remit, case: problem, payout }: Facts): Step[] {
  const steps: (Step | null)[] = [
    closing && {
      ...{ kind: "closing", id: closing.id, by: closing.cashierName, byId: closing.cashierId },
      ...{ at: closing.closedAt ?? closing.startedAt, isDone: closing.closedAt !== null },
    },
    settlement && {
      ...{ kind: "settlement", id: settlement.id, by: settlement.byName, byId: settlement.byId },
      ...{ at: settlement.at, isDone: true },
    },
    remit && {
      ...{ kind: "remit", id: remit.id, by: remit.receiverName ?? remit.senderName },
      byId: remit.receiverId ?? remit.senderId,
      ...{ at: remit.receivedAt ?? remit.sentAt ?? remit.createdAt },
      isDone: remit.receivedAt !== null,
    },
    problem && {
      ...{ kind: "case", id: problem.id, by: problem.ownerName, at: problem.openedAt },
      byId: problem.ownerId,
      isDone: problem.closedAt !== null,
    },
    payout && {
      ...{ kind: "payout", id: payout.id },
      by: payout.paidByName ?? payout.approvedByName ?? payout.preparedByName,
      byId: payout.paidBy ?? payout.approvedBy ?? payout.preparedBy,
      at: payout.paidAt ?? payout.outAt ?? payout.approvedAt ?? payout.createdAt,
      isDone: payout.paidAt !== null,
    },
  ];
  return steps.filter((step) => step !== null);
}

/** سياسات القاعدة نفسها تقول ما يفتحه، فلا يظهر رابط يُرفض بعد الضغط */
async function openedBy(tx: Tx, steps: Step[]): Promise<Set<string>> {
  if (steps.length === 0) return new Set();
  const { rows } = await tx.execute<{ kind: string }>(
    sql.join(
      steps.map(
        ({ kind, id }) => sql`select ${kind} as kind from ${TABLES[kind]} where id = ${id}`,
      ),
      sql` union all `,
    ),
  );
  return new Set(rows.map(({ kind }) => kind));
}

/** زملاؤه الذين يفتح ملفاتهم */
async function colleaguesIn(tx: Tx, actor: Actor, steps: Step[]): Promise<Set<string>> {
  const ids = steps.map(({ byId }) => byId).filter((id) => id !== null);
  if (ids.length === 0 || !can(actor, "users.read")) return new Set();
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(inArray(users.id, ids), colleaguesInScope(actor)));
  return new Set(rows.map(({ id }) => id));
}

const sinceOf = (place: MoneyPlace | null, facts: Facts): Date | null => {
  const { cashAt, paidAt, deliveredAt, remit, settlement, payout } = facts;
  const times: Record<MoneyPlace, Date | null | undefined> = {
    customer: null,
    courier: deliveredAt,
    carrier: deliveredAt,
    branch: cashAt,
    to_company: remit?.sentAt,
    company: remit?.receivedAt ?? settlement?.at ?? cashAt,
    to_merchant: payout?.outAt,
    paid: paidAt,
  };
  return (place && times[place]) ?? null;
};

/** بعد أن رأى السائل الشحنة في نطاقه */
export async function moneyAnswer(
  tx: Tx,
  actor: Actor,
  shipmentId: number,
): Promise<ShipmentMoney> {
  const [facts] = await elevated(tx, () => factsOf(tx, shipmentId));
  if (!facts) throw new Error(`shipment ${shipmentId} is gone`);
  const { due, courier, carrier, branchName, payingBranchName, payout } = facts;
  const place = facts.isWithCustomer ? "customer" : facts.place;
  const steps = stepsOf(facts);
  const opened = await openedBy(tx, steps);
  const colleagues = await colleaguesIn(tx, actor, steps);
  return {
    place,
    isMerchantPaid: due === "paid",
    due,
    holderName: place === "courier" ? courier : place === "carrier" ? carrier : null,
    since: sinceOf(place, facts)?.toISOString() ?? null,
    branchName,
    payingBranchName,
    payoutStatus: payout?.status ?? null,
    papers: steps
      .map(({ byId, at, ...step }) => ({
        ...{ ...step, at: at.toISOString(), opens: opened.has(step.kind) },
        byId: byId !== null && colleagues.has(byId) ? byId : null,
      }))
      // قضية لا يفتحها قد تكون عنه، فلا يعرف بها من هنا
      .filter(({ kind, opens }) => kind !== "case" || opens),
  };
}
