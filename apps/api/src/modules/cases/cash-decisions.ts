/**
 * قرار النقص والزيادة والمندوب الذي انقطع. النقص يبقى باسم صاحبه حتى يُقرر: تتحمله الشركة، أو يصل النقد،
 * أو يبدأ إجراء تحميله.
 * والزيادة أمانة: يوافق المدير على إعادتها، ويصرفها غيره من صندوقه.
 * من عدّ النقد لا يقرر في فرقه، ولو كان اليوم مديراً في فرع يغطيه.
 */
import {
  boxLine,
  type CaseDecision,
  type CaseOutcome,
  can,
  type caseDecisionBody,
  type EntryKind,
  isBeingCharged,
  isDepositDecision,
  type Line,
  UNCLAIMED_DAYS,
  type WorkRules,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { cases, shipments } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { boxOf, boxTooSmall, lockBox, postEntry } from "../../lib/ledger.ts";
import { inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { decidePart, isPartVerdict } from "../carriers/partial-refusal.ts";
import { settleAbsent } from "../cash/absence.ts";
import { relieve } from "../charges/charge-debt.ts";
import { holdCourier } from "../courier-days/duty.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { waitForOrder } from "../shipments/order-parcels.ts";
import { holdShipment } from "../shipments/shipment-row.ts";
import {
  addEvent,
  type CaseRow,
  caseClosed,
  closeCase,
  lockCase,
  NOT_WAITING,
  saveCase,
} from "./case-file.ts";
import { countersOf } from "./cash-counters.ts";
import { decideDeposit, returnUnclaimed } from "./deposit-decisions.ts";

type CashDecision = "company_bears" | "cash_found" | "cash_returned";
const isCashDecision = (decision: CaseDecision): decision is CashDecision =>
  decision === "company_bears" || decision === "cash_found" || decision === "cash_returned";

/** ما يستطيع هذا المستخدم أن يقرره الآن في هذه القضية */
export function decisionsFor(
  actor: Actor,
  row: CaseRow,
  { rules, counters }: { rules: WorkRules; counters: readonly string[] },
): CaseDecision[] {
  if (actor.id === row.heldById) return [];
  const decides = can(actor, "differences.decide") && !counters.includes(actor.id);
  if (row.closedAt) {
    const wasKept = row.outcome === "unclaimed" && actor.scope === "company";
    return decides && wasKept ? ["payer_found"] : [];
  }
  if (row.kind === "courier_absent") {
    const mayAt = row.openedAt.getTime() + rules.absenceHours * 3_600_000;
    return decides && Date.now() >= mayAt ? ["settle_absent"] : [];
  }
  const isAbove = actor.scope !== "branch";
  const holdsBox = can(actor, "cash.receive");
  if (row.kind === "cash_shortage") {
    const options: [CaseDecision, boolean][] = [
      [
        "company_bears",
        decides && !isBeingCharged(row) && (isAbove || row.value <= rules.waiveLimit),
      ],
      ["cash_found", holdsBox],
    ];
    return options.filter(([, allowed]) => allowed).map(([decision]) => decision);
  }
  if (row.kind === "carrier_partial") {
    // من سأل التاجر وفتحها لا يحمّل الشركة
    const isOffice = actor.scope === "company" && actor.id !== row.openedBy;
    return decides && isOffice ? ["carrier_bears", "company_bears", "not_delivered"] : [];
  }
  if (row.kind !== "cash_surplus") return [];
  if (row.returnApprovedBy === null) {
    return decides ? ["approve_return", ...depositDecisionsFor(actor, row, rules)] : [];
  }
  // من سجّل الزيادة لا يصرفها
  return holdsBox && actor.id !== row.returnApprovedBy && actor.id !== row.openedBy
    ? ["cash_returned"]
    : [];
}

/** غير إعادتها. ما يمحو نقصاً أو ديناً على المندوب حده حد الإعفاء، وسداد دينه ليس لمن ألغى التسليم */
function depositDecisionsFor(
  { id, scope }: Actor,
  { shipmentId, value, openedAt, openedBy }: CaseRow,
  { waiveLimit }: WorkRules,
): CaseDecision[] {
  const isOld = Date.now() - openedAt.getTime() >= UNCLAIMED_DAYS * 86_400_000;
  const mayRelieve = shipmentId !== null && (scope !== "branch" || value <= waiveLimit);
  const options: [CaseDecision, boolean][] = [
    ["never_collected", mayRelieve],
    ["kept_goods", shipmentId !== null],
    ["covers_debt", mayRelieve && id !== openedBy],
    ["unclaimed", isOld && scope === "company"],
  ];
  return options.filter(([, allowed]) => allowed).map(([decision]) => decision);
}

interface Effect {
  outcome: CaseOutcome;
  kind: EntryKind;
  lines: Line[];
}

export class CashDecisionsService {
  readonly #db: Db;
  readonly #operations: OperationsService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
  }

  decide(
    actor: Actor,
    id: number,
    { decision, amount, paper, note }: z.output<typeof caseDecisionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockForDecision(tx, actor, id);
      const { rules } = await workplaceOf(tx, row.branchId);
      const counters = (await countersOf(tx, [row])).get(id) ?? [];
      if (!decisionsFor(actor, row, { rules, counters }).includes(decision)) {
        throw forbidden("هذا القرار ليس لك في هذه القضية");
      }
      if (!note) throw invalidField("note", "اكتب السبب");
      const now = new Date();
      if (decision === "settle_absent") {
        await settleAbsent(tx, actor, holderOf(row), note, meta);
      } else if (decision === "approve_return") {
        await saveCase(tx, id, {
          returnApprovedBy: actor.id,
          decisionNote: note,
          stage: "decided",
          ...NOT_WAITING,
        });
        await addEvent(tx, id, "decided", actor, note);
      } else if (decision === "payer_found") {
        await returnUnclaimed(tx, actor, row, note);
      } else if (isDepositDecision(decision)) {
        await decideDeposit(tx, actor, row, { decision, amount: amount ?? null, paper, note });
      } else if (row.kind === "carrier_partial" && isPartVerdict(decision)) {
        await decidePart(tx, this.#operations, actor, { file: row, verdict: decision, note });
      } else if (isCashDecision(decision)) {
        // وصل النقد قبل أن يُحسم تحميله
        await relieve(tx, id, row.value, actor, note);
        const { outcome, ...entry } = await effectOf(tx, actor, row, decision);
        await postEntry(tx, {
          ...entry,
          at: now,
          branchId: row.branchId,
          actor,
          documentId: id,
          note,
        });
        await closeCase(tx, row, { outcome, actor, note });
      }
      await writeAudit(tx, meta, {
        actor,
        action: "cash.difference_decided",
        entity: { id, label: row.heldByName ?? "" },
        branchId: row.branchId,
        after: { decision, value: amount ?? row.value, paper, note },
      });
    });
  }
}

/** تُقرأ في نطاق المستخدم، ثم تُقفل بصلاحية النظام: من يقرر لا يعدّل بقية القضايا */
async function lockForDecision(tx: Tx, actor: Actor, id: number): Promise<CaseRow> {
  const here = and(eq(cases.id, id), inBranches(actor, cases.branchId));
  const [seen] = await tx
    .select({
      ...{ kind: cases.kind, heldById: cases.heldById, shipmentId: cases.shipmentId },
      number: shipments.number,
    })
    .from(cases)
    .leftJoin(shipments, eq(shipments.id, cases.shipmentId))
    .where(here);
  if (!seen) throw notFound("القضية");
  // من يغلقها بعمله يقفل المندوب أو الشحنة قبلها، فالترتيب نفسه هنا
  if (seen.kind === "courier_absent" && seen.heldById) await holdCourier(tx, seen.heldById);
  if (seen.kind === "carrier_partial" && seen.shipmentId) {
    // قد يسلّمها القرار، فيأخذ أجرة الطلب من طرد آخر
    if (seen.number) await waitForOrder(tx, seen.number);
    await holdShipment(tx, seen.shipmentId);
  }
  const row = await lockCase(tx, id);
  if (row.closedAt && row.outcome !== "unclaimed") throw caseClosed();
  return row;
}

function holderOf({ id, heldById }: CaseRow): string {
  if (heldById === null) throw new Error(`case ${id} is on no one`);
  return heldById;
}

async function effectOf(
  tx: Tx,
  actor: Actor,
  row: CaseRow,
  decision: CashDecision,
): Promise<Effect> {
  const { branchId, value } = row;
  const box = boxOf(actor);
  if (decision === "cash_returned") {
    if ((await lockBox(tx, box)) < value) throw boxTooSmall();
    return {
      outcome: "cash_returned",
      kind: "surplus_returned",
      lines: [{ account: "customer_deposit", branchId, change: -value }, boxLine(box, -value)],
    };
  }
  const userId = holderOf(row);
  const settled: Line = { account: "difference", userId, change: -value };
  switch (decision) {
    case "company_bears":
      return {
        outcome: "company_bears",
        kind: "shortage_by_company",
        lines: [{ account: "difference_expense", branchId, change: value }, settled],
      };
    case "cash_found":
      return {
        outcome: "cash_found",
        kind: "shortage_found",
        lines: [boxLine(box, value), settled],
      };
  }
}
