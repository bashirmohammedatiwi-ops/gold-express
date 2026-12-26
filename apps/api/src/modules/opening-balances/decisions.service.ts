/** قرار الإدارة في قضايا الرصيد القديم. ما وافق عليه أحد في الدفعة لا يقرر فيه هو */
import {
  can,
  isLateCorrection,
  isWithin,
  needsGeneralManager,
  neverDelivered,
  type OpeningDecisionBody,
  objectionDifference,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  cases,
  merchantDues,
  openingObjections,
  openingScans,
  openings,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { postEntry } from "../../lib/ledger.ts";
import { type CaseRow, caseClosed, closeCase, lockCase } from "../cases/case-file.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import { coverShortage, missingFrom } from "../cases/deposit-decisions.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import { assertNumberIsFree, enterParcel } from "./old-parcel.ts";
import { correctDue, decidedBy, recordMove, refreshWaits } from "./statement-store.ts";

type Choice<K extends OpeningDecisionBody["decision"]> = Extract<
  OpeningDecisionBody,
  { decision: K }
>;
/** قضية تاجر من دفعة نقل، مقفلة مع ماله */
interface Subject {
  actor: Actor;
  row: CaseRow & { merchantId: number };
  opening: typeof openings.$inferSelect & { approvedAt: Date };
}

const ALLOWED: Partial<Record<CaseRow["kind"], OpeningDecisionBody["decision"][]>> = {
  opening_objection: ["objection"],
  moved_delivered: ["delivered", "never_delivered"],
  moved_paid: ["not_paid", "was_paid"],
};

export class OpeningDecisions {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  decide(actor: Actor, id: number, body: OpeningDecisionBody, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      if (actor.scope !== "company") throw forbidden("تقررها الإدارة العامة");
      const [seen] = await tx
        .select({ kind: cases.kind, merchantId: cases.merchantId })
        .from(cases)
        .where(eq(cases.id, id));
      const allowed = seen && ALLOWED[seen.kind];
      if (!allowed || seen.merchantId === null) throw notFound("القضية");
      if (!allowed.includes(body.decision)) {
        throw invalidField("decision", "هذا القرار ليس لهذه القضية");
      }
      const { merchantId } = seen;
      await elevated(tx, async () => {
        await lockMerchantMoney(tx, merchantId);
        const row = await lockCase(tx, id);
        if (row.closedAt) throw caseClosed();
        const opening = await openingOf(tx, row);
        assertMayDecide(actor, opening, body);
        await apply(tx, { actor, row: { ...row, merchantId }, opening }, body);
        // تحرر ما أوقفته القضية، فيُعاد حساب ما بقي من القديم
        await refreshWaits(tx, merchantId);
        await writeAudit(tx, meta, {
          ...{ actor, action: "opening.decided", branchId: row.branchId, merchantId },
          ...{ entity: { id, label: row.note }, after: { ...body } },
        });
      });
    });
  }
}

async function openingOf(tx: Tx, { openingId, shipmentId }: CaseRow): Promise<Subject["opening"]> {
  const [opening] = await tx
    .select()
    .from(openings)
    .where(
      openingId === null
        ? sql`${openings.id} = (select opening_id from moved_shipments
            where shipment_id = ${shipmentId})`
        : eq(openings.id, openingId),
    );
  if (!opening?.approvedAt || opening.status !== "approved") throw notFound("نقل الفرع");
  return { ...opening, approvedAt: opening.approvedAt };
}

/** إبقاء ما في الدفتر لا يحتاج المدير العام ولو تأخر */
const KEEPS = new Set<OpeningDecisionBody["decision"]>(["delivered", "not_paid"]);

function assertMayDecide(actor: Actor, opening: Subject["opening"], body: OpeningDecisionBody) {
  if (actor.id === opening.approvedBy || actor.id === opening.signedBy) {
    throw forbidden("وافقت على هذه الدفعة، فيقرر فيها غيرك");
  }
  if (KEEPS.has(body.decision) || can(actor, SYSTEM_PERMISSION)) return;
  if (isLateCorrection(opening.approvedAt, new Date())) {
    throw forbidden("مضت 60 يوماً على النقل، فالتصحيح للمدير العام");
  }
}

function apply(tx: Tx, subject: Subject, body: OpeningDecisionBody): Promise<void> {
  const { actor, row } = subject;
  const { note } = body;
  switch (body.decision) {
    case "objection":
      return decideObjections(tx, subject, body);
    case "never_delivered":
      return bringBack(tx, subject, body);
    case "was_paid":
      return deductPaid(tx, subject, body);
    case "delivered":
      return closeCase(tx, row, { outcome: "was_delivered", actor, note });
    case "not_paid":
      return closeCase(tx, row, { outcome: "not_paid", actor, note });
  }
}

/** كل فرق وحده: يُقبل كله أو بعضه أو يُرفض. وما قُبل سطر جديد، ولو كان الأول قد دُفع */
async function decideObjections(
  tx: Tx,
  { actor, row, opening }: Subject,
  { accepted, document, note }: Choice<"objection">,
): Promise<void> {
  const { merchantId, id: caseId } = row;
  const objections = await tx
    .select()
    .from(openingObjections)
    .where(eq(openingObjections.caseId, caseId))
    .orderBy(asc(openingObjections.id));
  const amounts = new Map(accepted.map(({ objectionId, amount }) => [objectionId, amount]));
  if (accepted.some(({ objectionId }) => !objections.some(({ id }) => id === objectionId))) {
    throw invalidField("accepted", "ليس من اعتراضات هذه القضية");
  }
  if (document === null) await assertWithinDoubt(tx, actor, merchantId, [...amounts.values()]);
  for (const { id, written, said, label } of objections) {
    const amount = amounts.get(id) ?? 0;
    if (!isWithin(amount, objectionDifference(written, said))) {
      throw invalidField("accepted", `المقبول من «${label}» خارج الخلاف`);
    }
    await tx
      .update(openingObjections)
      .set({ accepted: amount, isUnproven: document === null, decidedAt: new Date() })
      .where(eq(openingObjections.id, id));
    if (amount === 0) continue;
    const about = { reason: `اعتراض مقبول: ${label}` };
    const { branchId, id: openingId } = opening;
    const change = await correctDue(tx, {
      ...{ branchId, merchantId, amount, about, actor, documentId: caseId },
    });
    const move = { openingId, branchId, merchantId, caseId, amount };
    await recordMove(
      tx,
      { ...decidedBy("objection", actor), ...move, reason: note, paper: document },
      change,
    );
  }
  // بلا اعتراضات: لم يوافق على تصحيح ينقص حقه، فيبقى رصيده كما هو
  const isRefused = objections.length > 0 && [...amounts.values()].every((amount) => amount === 0);
  await closeCase(tx, row, { outcome: isRefused ? "refused" : "accepted", actor, note });
}

/** الحد لكل اعتراضاته معاً، فلا يُقسم مبلغ كبير على قضايا */
async function assertWithinDoubt(tx: Tx, actor: Actor, merchantId: number, now: number[]) {
  if (can(actor, SYSTEM_PERMISSION)) return;
  const { before } = onlyRow(
    await tx
      .select({
        before: sql<number>`coalesce(sum(abs(${openingObjections.accepted})), 0)`.mapWith(Number),
      })
      .from(openingObjections)
      .where(and(eq(openingObjections.merchantId, merchantId), openingObjections.isUnproven)),
  );
  if (needsGeneralManager(now.reduce((sum, amount) => sum + Math.abs(amount), before))) {
    throw forbidden("بلا وثيقة، ومجموع ما قُبل له تجاوز الحد. يقرره المدير العام");
  }
}

/** لم تُسلّم: يُلغى سطرها، وتدخل المخزن برقمها القديم، ويُعرف أين نقدها */
async function bringBack(
  tx: Tx,
  { actor, row, opening }: Subject,
  { boxOwnerId, missing, shipment, note }: Choice<"never_delivered">,
): Promise<void> {
  const { id: caseId, merchantId } = row;
  const { branchId, id: openingId } = opening;
  const due = onlyRow(
    await tx
      .update(merchantDues)
      .set({ voidAt: new Date(), heldByCaseId: null })
      .where(and(eq(merchantDues.heldByCaseId, caseId), sql`${merchantDues.paidAt} is null`))
      .returning(),
  );
  const { cash, fee, oldNumber } = due;
  if (oldNumber === null) throw new Error(`case ${caseId} is about a line with no parcel`);
  if (missing > cash) throw invalidField("missing", "أكبر من مبلغها");
  const holder = await boxOwnerOf(tx, openingId, boxOwnerId);
  if (missing > 0) await takeOffShortage(tx, actor, { openingId, boxOwnerId, missing }, note);
  const { kind, lines } = neverDelivered(branchId, merchantId, { cash, fee, missing, boxOwnerId });
  const at = new Date();
  await postEntry(tx, { kind, lines, at, branchId, documentId: caseId, actor, note });
  await openCashCase(tx, {
    ...{ subject: { openingId }, branchId, difference: cash - missing, holder, actor },
    note: `نقد الشحنة ${oldNumber} دخل الصندوق وهي لم تُسلّم. يُعاد لمن دفعه`,
  });
  await assertNumberIsFree(tx, oldNumber);
  const { foundIn } = onlyRow(
    await tx
      .select({ foundIn: openingScans.branchId })
      .from(openingScans)
      .where(and(eq(openingScans.openingId, openingId), eq(openingScans.code, oldNumber))),
  );
  const parcel = { ...shipment, oldNumber, merchantId, cash, fee, openingId, maybePaid: null };
  const { id: shipmentId } = await enterParcel(tx, actor, { ...parcel, branchId: foundIn });
  await recordMove(
    tx,
    {
      ...{ ...decidedBy("case", actor), openingId, branchId, merchantId, caseId },
      ...{ amount: fee - cash, oldNumber, reason: note, shipmentId },
    },
    -fee,
  );
  await closeCase(tx, row, { outcome: "never_delivered", actor, note });
}

async function boxOwnerOf(tx: Tx, openingId: number, userId: string) {
  const { rows } = await tx.execute<{ id: string; name: string }>(sql`
    select user_id as id, user_name as name from opening_counts
    where opening_id = ${openingId} and user_id = ${userId}`);
  const [holder] = rows;
  if (!holder) throw invalidField("boxOwnerId", "لم يُعدّ له صندوق ليلة النقل");
  return holder;
}

async function takeOffShortage(
  tx: Tx,
  actor: Actor,
  { openingId, boxOwnerId, missing }: { openingId: number; boxOwnerId: string; missing: number },
  note: string,
): Promise<void> {
  const [found] = await tx
    .select({ id: cases.id })
    .from(cases)
    .where(
      and(
        eq(cases.openingId, openingId),
        eq(cases.kind, "cash_shortage"),
        eq(cases.heldById, boxOwnerId),
      ),
    )
    .orderBy(desc(cases.id))
    .limit(1);
  const shortage = found && (await lockCase(tx, found.id));
  const left = shortage ? missingFrom(shortage) : 0;
  if (!shortage || missing > left) {
    throw invalidField("missing", `نقص صندوقه ${left.toLocaleString("en")} د.ع فقط`);
  }
  await coverShortage(tx, actor, shortage, missing, note);
}

/** دُفعت في القديم: خصم يلتقي بما استحق عنها هنا، فلا يُدفع له مرتين */
async function deductPaid(
  tx: Tx,
  { actor, row, opening }: Subject,
  { document, note }: Choice<"was_paid">,
): Promise<void> {
  const { id: caseId, merchantId, shipmentId } = row;
  const [due] = await tx
    .select()
    .from(merchantDues)
    .where(
      and(
        eq(merchantDues.shipmentId, shipmentId ?? 0),
        eq(merchantDues.kind, "delivery"),
        sql`${merchantDues.voidAt} is null`,
      ),
    )
    .orderBy(desc(merchantDues.id))
    .limit(1);
  if (!due) throw new AppError(409, "not_delivered", "أُلغي تسليمها، فلا مال عنها الآن");
  const amount = -due.amount;
  const about = { reason: `دُفعت في النظام القديم، الوثيقة ${document}` };
  const { branchId, id: openingId } = opening;
  const change = await correctDue(tx, {
    ...{ branchId, merchantId, amount, about, actor, documentId: caseId },
  });
  await recordMove(
    tx,
    {
      ...{ ...decidedBy("case", actor), openingId, branchId, merchantId, caseId, amount },
      ...{ reason: note, paper: document, shipmentId },
    },
    change,
  );
  await closeCase(tx, row, { outcome: "was_paid", actor, note });
}
