/** كشف الرصيد القديم في تطبيق التاجر: يراه صاحب الحساب وحده، ويوافق عليه أو يعترض على أسطر منه */
import {
  type OwnOpening,
  type OwnOpeningPage,
  objectionDifference,
  objectionProblem,
  objectUntil,
  type openingAnswerBody,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  branches,
  merchantDues,
  movedShipments,
  openingMoves,
  openingObjections,
  shipments,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { signerOf } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { openCase } from "../cases/case-file.ts";
import { stillCan } from "../merchant-team/places.ts";
import { hasLeftBox, lockMerchantMoney, recountOpenPayout, UNPAID } from "../payouts/dues.ts";
import { agreeToMove, turnDown } from "./move-steps.ts";
import {
  lockStatement,
  type Opened,
  refreshWaits,
  saveStatement,
  statementOf,
} from "./statement-store.ts";

type Answer = z.output<typeof openingAnswerBody>;
type Objection = Extract<Answer, { answer: "objected" }>["objections"][number];
type DueRow = typeof merchantDues.$inferSelect;

export class OwnOpeningService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(member: Member): Promise<OwnOpeningPage> {
    return this.#db.asMember(member, (tx) => elevated(tx, () => pageOf(tx, member.merchantId)));
  }

  answer(member: Member, body: Answer, meta: RequestMeta): Promise<OwnOpeningPage> {
    return this.#change(member, async (tx) => {
      const opened = await lockStatement(tx, member.merchantId);
      const { statement, opening } = opened;
      if (body.answer === "agreed") {
        if (statement.answer !== null) throw new AppError(409, "answered", "أجبت على كشفك من قبل");
      } else {
        if (new Date() > objectUntil(opening.approvedAt)) {
          throw new AppError(409, "objection_ended", "انتهت مدة الاعتراض. افتح طلب مساعدة ونراجعه");
        }
        await object(tx, member, opened, body.objections);
      }
      await saveStatement(tx, statement, {
        ...{ answer: body.answer, answeredAt: new Date(), answeredByName: member.fullName },
      });
      await refreshWaits(tx, member.merchantId);
      await writeAudit(tx, meta, {
        ...{ actor: null, member, merchantId: member.merchantId, branchId: opening.branchId },
        action: `opening.${body.answer}`,
        entity: { id: opening.id, label: member.merchantName },
        after: { amount: statement.balance },
      });
    });
  }

  /** تصحيح ينقص حقه، أو شحنة نقول إنها له */
  consent(
    member: Member,
    moveId: number,
    agree: boolean,
    meta: RequestMeta,
  ): Promise<OwnOpeningPage> {
    return this.#change(member, async (tx) => {
      const [move] = await tx
        .select()
        .from(openingMoves)
        .where(and(eq(openingMoves.id, moveId), eq(openingMoves.merchantId, member.merchantId)))
        .for("update");
      if (!move) throw notFound("الطلب");
      const by = { member, signer: signerOf(member), name: member.fullName };
      if (agree) await agreeToMove(tx, move, by, meta);
      else await turnDown(tx, move, by, "لم يوافق التاجر", meta);
    });
  }

  #change(member: Member, run: (tx: Tx) => Promise<void>): Promise<OwnOpeningPage> {
    return this.#db.asMember(member, async (tx) => {
      // ربما أُوقف وضغطته في الطريق
      if (!(await stillCan(tx, member.id, "account.own"))) throw forbidden("لصاحب الحساب وحده");
      return elevated(tx, async () => {
        await lockMerchantMoney(tx, member.merchantId);
        await run(tx);
        return pageOf(tx, member.merchantId);
      });
    });
  }
}

/** قضية واحدة لما اعترض عليه معاً. ما نعترف به يُدفع الآن، والخلاف وحده يتوقف */
async function object(tx: Tx, member: Member, { opening }: Opened, objections: Objection[]) {
  const { merchantId } = member;
  const ids = objections.flatMap(({ dueId }) => dueId ?? []);
  if (new Set(ids).size < ids.length) throw invalidField("objections", "سطر مكتوب مرتين");
  const dues = await tx
    .select()
    .from(merchantDues)
    .where(
      and(
        inArray(merchantDues.id, ids),
        eq(merchantDues.merchantId, merchantId),
        eq(merchantDues.kind, "opening"),
        sql`${merchantDues.voidAt} is null`,
      ),
    );
  const read = objections.map((one, index) => {
    const due = dues.find(({ id }) => id === one.dueId) ?? null;
    if (one.dueId !== null && !due) throw invalidField(`objections.${index}`, "السطر ليس في كشفك");
    if (due?.heldByCaseId) {
      // يرسل أسطراً معاً، فيُقال له أيها يتركه
      const name = due.oldNumber ?? due.reason;
      throw new AppError(
        409,
        "in_case",
        `«${name}» تراجعه الإدارة الآن، وتخبرك بنتيجته. أرسل الباقي بدونه`,
      );
    }
    if (due && due.cashAt?.getTime() !== opening.approvedAt.getTime()) {
      throw new AppError(409, "after_opening", "كُتب هذا السطر بعد النقل. افتح طلب مساعدة ونراجعه");
    }
    const problem = objectionProblem(due?.amount ?? null, one.said);
    if (problem) throw invalidField(`objections.${index}`, problem);
    const label = due ? (due.oldNumber ?? due.reason ?? "") : (one.oldNumber ?? "رصيد سابق");
    return { ...one, due, label, difference: objectionDifference(due?.amount ?? null, one.said) };
  });
  await assertNew(tx, opening.id, merchantId, read);
  await assertNotHere(tx, merchantId, read);
  const caseId = await openCase(tx, {
    ...{ kind: "opening_objection", branchId: opening.branchId, openingId: opening.id, merchantId },
    value: read.reduce((sum, { difference }) => sum + Math.abs(difference), 0),
    actor: signerOf(member),
    note: read.map(({ label, note }) => `${label}: ${note}`).join("\n"),
  });
  await tx.insert(openingObjections).values(
    read.map(({ due, label, said, note }) => ({
      ...{ openingId: opening.id, merchantId, caseId, dueId: due?.id ?? null },
      ...{ label, written: due?.amount ?? null, said, note },
    })),
  );
  for (const { due, difference } of read) {
    // يقول إن له أكثر: المكتوب نعترف به، فيُدفع
    if (due && !(due.amount > 0 && difference > 0)) await hold(tx, due, caseId);
  }
}

async function assertNew(
  tx: Tx,
  openingId: number,
  merchantId: number,
  read: { due: DueRow | null; label: string }[],
): Promise<void> {
  const before = await tx
    .select({ dueId: openingObjections.dueId, label: openingObjections.label })
    .from(openingObjections)
    .where(
      and(eq(openingObjections.openingId, openingId), eq(openingObjections.merchantId, merchantId)),
    );
  const keyOf = (dueId: number | null, label: string) => dueId ?? label;
  const known = new Set(before.map(({ dueId, label }) => keyOf(dueId, label)));
  for (const { due, label } of read) {
    const key = keyOf(due?.id ?? null, label);
    if (known.has(key)) {
      throw new AppError(409, "objected_before", `اعترضت على «${label}» من قبل. افتح طلب مساعدة`);
    }
    known.add(key);
  }
}

/** «لم أجدها في الكشف» لرقم موجود: نقول له أين هو بدل قضية لا خلاف فيها */
async function assertNotHere(
  tx: Tx,
  merchantId: number,
  read: { due: DueRow | null; oldNumber: string | null }[],
): Promise<void> {
  const numbers = read.map(({ due, oldNumber }) => (due ? null : oldNumber));
  const asked = numbers.filter((number) => number !== null);
  if (asked.length === 0) return;
  const found = new Map<string | null, string>();
  const lines = await tx
    .select({ oldNumber: merchantDues.oldNumber })
    .from(merchantDues)
    .where(
      and(
        eq(merchantDues.merchantId, merchantId),
        inArray(merchantDues.oldNumber, asked),
        isNull(merchantDues.voidAt),
      ),
    );
  for (const { oldNumber } of lines) {
    found.set(oldNumber, `«${oldNumber}» سطر في كشفك. اختره واكتب ما تراه صحيحاً`);
  }
  const parcels = await tx
    .select({ oldNumber: shipments.oldNumber, number: shipments.number })
    .from(shipments)
    .where(
      and(
        eq(shipments.merchantId, merchantId),
        inArray(shipments.oldNumber, asked),
        ne(shipments.status, "cancelled"),
      ),
    );
  for (const { oldNumber, number } of parcels) {
    found.set(oldNumber, `«${oldNumber}» بين شحناتك برقم ${number}، ومالها يُحسب عند تسليمها`);
  }
  for (const [index, number] of numbers.entries()) {
    const where = number === null ? undefined : found.get(number);
    if (where) throw invalidField(`objections.${index}`, where);
  }
}

/** لا يُدفع ولا يُخصم حتى تُحسم قضيته، إلا إذا خرج نقده من الصندوق */
async function hold(tx: Tx, due: DueRow, caseId: number): Promise<void> {
  if (await hasLeftBox(tx, due)) return;
  await tx
    .update(merchantDues)
    .set({ heldByCaseId: caseId, payoutId: null })
    .where(and(eq(merchantDues.id, due.id), UNPAID));
  if (due.payoutId !== null) await recountOpenPayout(tx, due.merchantId);
}

async function pageOf(tx: Tx, merchantId: number): Promise<OwnOpeningPage> {
  const waiting = await tx
    .select()
    .from(openingMoves)
    .where(
      and(
        eq(openingMoves.merchantId, merchantId),
        eq(openingMoves.status, "waiting"),
        openingMoves.needsMerchant,
        sql`${openingMoves.merchantAt} is null`,
      ),
    )
    .orderBy(asc(openingMoves.id));
  return {
    statement: await view(tx, merchantId),
    requests: waiting.map(({ id, amount, reason, details }) => ({
      ...{ id, reason, amount: amount || null },
      shipment:
        details && "shipment" in details
          ? {
              ...{ oldNumber: details.shipment.oldNumber, cash: details.shipment.cash },
              wasPaid: details.shipment.wasPaid === "yes",
            }
          : null,
    })),
  };
}

async function view(tx: Tx, merchantId: number): Promise<OwnOpening | null> {
  const found = await statementOf(tx, merchantId);
  if (!found) return null;
  const { statement, opening } = found;
  const { branchName } = onlyRow(
    await tx
      .select({ branchName: branches.name })
      .from(branches)
      .where(eq(branches.id, opening.branchId)),
  );
  const [corrected] = await tx
    .select({ sum: sql<number>`coalesce(sum(${merchantDues.amount}), 0)`.mapWith(Number) })
    .from(merchantDues)
    .where(
      and(
        ...[eq(merchantDues.merchantId, merchantId), eq(merchantDues.kind, "opening")],
        ...[ne(merchantDues.cashAt, opening.approvedAt), isNull(merchantDues.voidAt)],
      ),
    );
  const objections = await tx
    .select()
    .from(openingObjections)
    .where(
      and(
        eq(openingObjections.openingId, opening.id),
        eq(openingObjections.merchantId, merchantId),
      ),
    )
    .orderBy(asc(openingObjections.id));
  return {
    ...{ openedAt: opening.approvedAt.toISOString(), branchName, balance: statement.balance },
    correctedBy: corrected?.sum ?? 0,
    // ما دخل بالدفعة نفسها
    lineCount: await tx.$count(
      merchantDues,
      and(
        eq(merchantDues.merchantId, merchantId),
        eq(merchantDues.kind, "opening"),
        eq(merchantDues.cashAt, opening.approvedAt),
      ),
    ),
    shipmentCount: await tx.$count(
      movedShipments,
      and(
        eq(movedShipments.openingId, opening.id),
        sql`${movedShipments.shipmentId} in (select ${shipments.id} from ${shipments}
          where ${shipments.merchantId} = ${merchantId})`,
      ),
    ),
    isConfirmed: statement.confirmedAt !== null,
    ...{ answer: statement.answer, answeredByName: statement.answeredByName },
    objectUntil: objectUntil(opening.approvedAt).toISOString(),
    objections: objections.map(({ id, dueId, label, written, said, accepted }) => ({
      ...{ id, dueId, label, written, said, accepted },
    })),
  };
}
