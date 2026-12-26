/**
 * ملف القضية: فتحها، وما يُكتب فيها، وإغلاقها. كل قسم يفتح قضية أو يغلقها يمر من هنا،
 * فلا قضية بلا صاحب ومهلة، ولا تغيير بلا سطر في سجلها.
 */
import { type CaseEventKind, type CaseKind, type CaseOutcome, problemOf } from "@dahab/shared";
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { caseEvents, cases, merchantDues } from "../../db/schema/index.ts";
import type { Signer } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { Post } from "../../lib/owners.ts";
import { dueAt } from "../../lib/workplace.ts";
import { pauseEarlyPay } from "../early-pay/pause.ts";
import {
  hasLeftBox,
  isRepaymentFrom,
  lockMerchantMoney,
  recountOpenPayout,
} from "../payouts/dues.ts";
import { allowanceAt, postFor, startLevel } from "./case-owner.ts";

export type CaseRow = typeof cases.$inferSelect;
type Values = typeof cases.$inferInsert;
/** null للنظام نفسه */
export type Who = Signer | null;

export interface NewCase
  extends Pick<
    Values,
    | "shipmentId"
    | "closingId"
    | "transferId"
    | "boxCheckId"
    | "openingId"
    | "merchantId"
    | "otherBranchId"
  > {
  kind: CaseKind;
  /** null لما يحدث في الإدارة العامة */
  branchId: number | null;
  /** من تخصه. لا يكون صاحبها ولا يقرر فيها */
  holder?: { id: string | null; name: string } | undefined;
  /** المشتكى عليه مدير، فلا تصل القضية إليه ولا إلى فرعه */
  isAboutManager?: boolean;
  value: number;
  note: string;
  actor: Who;
}

export async function openCase(tx: Tx, about: NewCase): Promise<number> {
  const { kind, branchId, holder, isAboutManager = false, actor, ...rest } = about;
  const problem = problemOf(kind);
  if ((problem.holdsDue || problem.stopsEarlyMoney) && rest.merchantId)
    await lockMerchantMoney(tx, rest.merchantId);
  const id = await elevated(tx, async () => {
    const level = startLevel(kind, isAboutManager ? null : branchId);
    const post = await postFor(tx, {
      kind,
      branchId,
      level,
      except: [holder?.id ?? null],
    });
    const { id } = onlyRow(
      await tx
        .insert(cases)
        .values({
          ...rest,
          ...post,
          kind,
          branchId,
          heldById: holder?.id ?? null,
          heldByName: holder?.name ?? null,
          openedBy: actor?.id ?? null,
          openedByName: actor?.fullName ?? null,
          isPrivate: isAboutManager || problem.isPrivate === true,
          dueAt: await dueAt(tx, branchId, problem.allowance),
        })
        .returning({ id: cases.id }),
    );
    await addEvent(tx, id, "opened", actor, rest.note);
    return id;
  });
  if (problem.holdsDue && rest.merchantId && rest.shipmentId) {
    await holdDue(tx, id, rest.merchantId, rest.shipmentId);
  }
  if (problem.stopsEarlyMoney && rest.merchantId) {
    await pauseEarlyPay(tx, rest.merchantId, "fraud");
  }
  return id;
}

export async function addEvent(
  tx: Tx,
  caseId: number,
  kind: CaseEventKind,
  actor: Who,
  note: string | null = null,
): Promise<void> {
  await elevated(tx, () =>
    tx.insert(caseEvents).values({
      caseId,
      kind,
      actorId: actor?.id ?? null,
      actorName: actor?.fullName ?? null,
      note,
    }),
  );
}

export async function saveCase(tx: Tx, id: number, values: Partial<Values>): Promise<void> {
  await elevated(tx, () => tx.update(cases).set(values).where(eq(cases.id, id)));
}

/** يقفلها بصلاحية النظام بعد أن رآها المستخدم في نطاقه */
export async function lockCase(tx: Tx, id: number): Promise<CaseRow> {
  return onlyRow(
    await elevated(tx, () => tx.select().from(cases).where(eq(cases.id, id)).for("update")),
  );
}

export const caseClosed = () => new AppError(409, "case_closed", "أُغلقت هذه القضية");

/** ما يُكتب عند الانتقال من الانتظار إلى أي حال */
export const NOT_WAITING = { waitingFor: null, waitingSince: null } as const;

export async function closeCase(
  tx: Tx,
  row: Pick<CaseRow, "id" | "merchantId">,
  { outcome, actor, note }: { outcome: CaseOutcome; actor: Who; note: string | null },
): Promise<void> {
  await saveCase(tx, row.id, {
    ...NOT_WAITING,
    stage: "closed",
    outcome,
    closedAt: new Date(),
    closedBy: actor?.id ?? null,
    decisionNote: note,
  });
  await addEvent(tx, row.id, "closed", actor, note);
  if (row.merchantId) await releaseDue(tx, row.id);
}

/** ينقلها إلى من يقرر، ومعها مهلته */
export async function handOver(tx: Tx, row: CaseRow, post: Post, due?: Date): Promise<void> {
  await saveCase(tx, row.id, {
    ...post,
    dueAt:
      due ??
      (await elevated(tx, () =>
        dueAt(tx, row.branchId, allowanceAt(row.kind, row.branchId, post.level)),
      )),
  });
}

/** مبلغ عليه خلاف لا يُدفع قبل حسمه، إلا إذا خرج من الصندوق */
async function holdDue(tx: Tx, caseId: number, merchantId: number, shipmentId: number) {
  const due = await elevated(tx, async () => {
    const [row] = await tx
      .select()
      .from(merchantDues)
      .where(
        and(
          eq(merchantDues.shipmentId, shipmentId),
          eq(merchantDues.kind, "delivery"),
          isNull(merchantDues.voidAt),
          isNull(merchantDues.paidAt),
        ),
      )
      .orderBy(desc(merchantDues.id))
      .limit(1);
    return row;
  });
  if (!due || (await hasLeftBox(tx, due))) return;
  await elevated(tx, () =>
    tx
      .update(merchantDues)
      .set({ heldByCaseId: caseId, payoutId: null })
      .where(or(eq(merchantDues.id, due.id), isRepaymentFrom(shipmentId))),
  );
  if (due.payoutId !== null) await recountOpenPayout(tx, merchantId);
}

const releaseDue = (tx: Tx, caseId: number) =>
  elevated(tx, () =>
    tx
      .update(merchantDues)
      .set({ heldByCaseId: null })
      .where(eq(merchantDues.heldByCaseId, caseId)),
  );
