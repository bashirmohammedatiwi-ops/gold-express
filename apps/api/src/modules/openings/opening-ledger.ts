/** دخول أرصدة الدفعة: لكل تاجر سطوره وقيده، ولكل صندوق ومندوب ودين قيده وقضيته. يرجع ما صار للفرع */
import {
  type BranchStage,
  openingBox,
  openingCourier,
  openingDebt,
  openingDue,
  openingWait,
  type PostedLines,
} from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantDues, openingScans, openingStatements } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { postEntry } from "../../lib/ledger.ts";
import { closeCase, openCase } from "../cases/case-file.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import { monthsAfter } from "../charges/charge-debt.ts";
import { addCharge, addChargeEvent } from "../charges/charge-file.ts";
import { lockMerchantMoney, payeeOf } from "../payouts/dues.ts";
import type { MovedDue } from "./opening-check.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import type { OpeningState } from "./opening-state.ts";

interface Entering {
  opening: OpeningRecord;
  actor: Actor;
  at: Date;
  stageBefore: BranchStage;
}
type Post = (posted: PostedLines, note?: string) => Promise<void>;

export async function enterMoney(
  tx: Tx,
  about: Entering,
  { dues, state }: { dues: MovedDue[]; state: OpeningState },
): Promise<number> {
  const { opening, actor, at } = about;
  let balance = 0;
  const post: Post = async ({ kind, lines }, note) => {
    balance += lines
      .filter(({ account }) => account === "opening_balance")
      .reduce((sum, { change }) => sum + change, 0);
    const { branchId, id: documentId } = opening;
    await postEntry(tx, { kind, lines, at, branchId, documentId, actor, note: note ?? null });
  };
  await enterDues(tx, about, dues, state.calls, post);
  await enterCash(tx, about, state.counts, post);
  await enterDebts(tx, about, state.debts, post);
  return balance;
}

async function enterDues(
  tx: Tx,
  { opening, at, actor }: Entering,
  dues: MovedDue[],
  calls: OpeningState["calls"],
  post: Post,
): Promise<void> {
  const delivered = await tx
    .select({ code: openingScans.code })
    .from(openingScans)
    .where(and(eq(openingScans.openingId, opening.id), eq(openingScans.result, "delivered")));
  const stillHere = new Set(delivered.map(({ code }) => code));
  const byMerchant = Map.groupBy(dues, ({ merchant }) => merchant.id);
  for (const merchantId of [...byMerchant.keys()].toSorted((a, b) => a - b)) {
    const his = byMerchant.get(merchantId) ?? [];
    await lockMerchantMoney(tx, merchantId);
    // ما دُفع قبل تسليمه ينتظر شحنته، فلا يلتقي ببقية القديم
    const settled = his.filter(({ isPrepaid }) => !isPrepaid);
    const call = calls.find((one) => one.merchantId === merchantId);
    // من لم يُطلب الاتصال به لا يتوقف رصيده على تأكيد
    const isConfirmed = call === undefined || call.result === "confirmed";
    const waits = openingWait(sumOf(settled), { isConfirmed, hasAnswered: false });
    const entered = await tx
      .insert(merchantDues)
      .values(
        his.map(({ row: { fields }, isPrepaid }) => ({
          ...{ kind: "opening" as const, merchantId, branchId: opening.branchId },
          ...{ oldNumber: fields.oldNumber, reason: fields.reason, amount: fields.net },
          ...{ cash: fields.cash, fee: fields.fee, cashAt: at, payeeId: payeeOf(merchantId) },
          // ليخرج في الكشف من الأقدم
          at: new Date(`${fields.day}T12:00:00+03:00`),
          waitsFor: isPrepaid ? ("shipment" as const) : waits,
        })),
      )
      .returning();
    const total = sumOf(his);
    await tx.insert(openingStatements).values({
      ...{ openingId: opening.id, merchantId, balance: total },
      ...(isConfirmed && { confirmedAt: at, confirmedBy: call?.calledBy }),
      ...(isConfirmed && { confirmedByName: call?.calledByName ?? actor.fullName }),
    });
    if (total !== 0) await post(openingDue(opening.branchId, merchantId, total));
    for (const due of entered) {
      if (due.amount < 0 || due.oldNumber === null || !stillHere.has(due.oldNumber)) continue;
      const caseId = await openCase(tx, {
        ...{ kind: "moved_delivered", branchId: opening.branchId, openingId: opening.id },
        ...{ merchantId, value: due.amount, actor },
        note: `رقمها القديم ${due.oldNumber}. الملف يقول سُلّمت، ومُسحت ليلة النقل وهي في رف المعزول`,
      });
      await tx
        .update(merchantDues)
        .set({ heldByCaseId: caseId })
        .where(eq(merchantDues.id, due.id));
    }
  }
}
const sumOf = (dues: MovedDue[]) => dues.reduce((sum, { row }) => sum + row.fields.net, 0);

async function enterCash(
  tx: Tx,
  { opening, actor, stageBefore }: Entering,
  counts: OpeningState["counts"],
  post: Post,
): Promise<void> {
  const { branchId, id: openingId } = opening;
  // من يعمل بالنظامين في صندوقه نقد الجديد، فالقديم في درج وحده حتى يُعرف أن النقل ثبت
  const drawer = stageBefore === "alongside" ? "old_cash" : "cash_box";
  for (const { userId, userName, isCourier, counted, booked, commission } of counts) {
    if (booked === null) throw new Error(`opening ${openingId} has a box with no old figure`);
    const about = {
      subject: { openingId },
      branchId,
      holder: { id: userId, name: userName },
      actor,
    };
    if (isCourier) {
      const entry = openingCourier(branchId, userId, { owed: booked, commission });
      if (entry.lines.length > 0) await post(entry);
      const note = "مندوب لم يُقفل يومه قبل نقل الفرع";
      await openCashCase(tx, { ...about, difference: -booked, note });
      continue;
    }
    if (counted === null) throw new Error(`opening ${openingId} has a box nobody counted`);
    const box = { account: drawer, branchId, userId } as const;
    for (const entry of openingBox(box, counted, booked)) await post(entry);
    const note = "فرق بين العدّ ليلة النقل والدفتر القديم";
    await openCashCase(tx, { ...about, difference: counted - booked, note });
  }
}

/** لكل دين قضية مغلقة تحمله، فيسدده من شاشة التحميل نفسها. ورقته وُقّعت قبلنا */
async function enterDebts(
  tx: Tx,
  { opening, actor, at }: Entering,
  debts: OpeningState["debts"],
  post: Post,
): Promise<void> {
  const { branchId, id: openingId } = opening;
  for (const { userId, userName, amount, instalment, reason, paper } of debts) {
    const caseId = await openCase(tx, {
      ...{ kind: "old_debt", branchId, openingId, value: amount, note: reason, actor },
      holder: { id: userId, name: userName },
    });
    const about = { id: caseId, merchantId: null };
    await closeCase(tx, about, { outcome: "employee_bears", actor, note: `ورقته ${paper}` });
    const { id } = await addCharge(tx, {
      ...{ caseId, userId, userName, branchId, isPrivate: false, ground: "signed_debt", reason },
      ...{ stage: "instalments", value: amount, amount, instalment, owedAt: at, decideBy: at },
      ...{ dueAt: monthsAfter(at, 1), openedBy: actor.id, openedByName: actor.fullName },
    });
    await addChargeEvent(tx, id, "agree", actor, { amount, paper });
    await post(openingDebt(branchId, userId, amount), reason);
  }
}
