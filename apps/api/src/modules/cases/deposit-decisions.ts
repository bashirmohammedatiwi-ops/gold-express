/**
 * أمانة بقيت بعد أن أُلغي تسليم شحنتها أو رجعت قطعة منها. إذا لم تعد إلى من دفعها فلأحد هذه الأسباب:
 * لم يُقبض النقد أصلاً (ت12 ج ود، وت13 ج)، أو احتفظ من دفع بالبضاعة (ت12 ب)،
 * أو لم يُعرف بعد 90 يوماً (ت12 هـ)، أو دفعه المندوب من ماله (ت12 و).
 */
import {
  type CaseOutcome,
  type DepositDecision,
  type EntryKind,
  isBeingCharged,
  type Line,
} from "@dahab/shared";
import { and, desc, eq, lte, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, merchantDues } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { postEntry } from "../../lib/ledger.ts";
import { relieve, repayFromDeposit } from "../charges/charge-debt.ts";
import { deliveryStands } from "../money/delivery-stands.ts";
import { addEvent, type CaseRow, closeCase, lockCase, saveCase } from "./case-file.ts";
import { reopen } from "./case-steps.service.ts";
import { reopenShortage } from "./late-cash.ts";

export interface DepositChoice {
  decision: DepositDecision;
  /** null لكل ما بقي من الأمانة */
  amount: number | null;
  /** رقم الورقة التي وقّعها المندوب، مع covers_debt */
  paper: string | null;
  note: string;
}

export async function decideDeposit(
  tx: Tx,
  actor: Actor,
  row: CaseRow,
  { decision, amount, paper, note }: DepositChoice,
): Promise<void> {
  const part = amount ?? row.value;
  if (part > row.value) throw invalidField("amount", "أكبر من الأمانة نفسها");
  switch (decision) {
    case "kept_goods":
    case "unclaimed": {
      if (decision === "kept_goods" && (await countedWith(tx, row)).isStanding) {
        const text = "تسليمها قائم، والأمانة ثمن ما رجع منها. فلا بضاعة بقيت عنده مقابلها";
        throw new AppError(409, "delivery_stands", text);
      }
      await post(tx, actor, row, note, "deposit_kept", [
        { account: "customer_deposit", branchId: row.branchId, change: -row.value },
        { account: "compensation_recovery", branchId: row.branchId, change: row.value },
      ]);
      return closeCase(tx, row, { outcome: decision, actor, note });
    }
    case "never_collected":
      await neverCollected(tx, actor, row, part, note);
      return shrink(tx, actor, row, part, note, "never_collected");
    case "covers_debt":
      if (!paper) throw invalidField("paper", "اكتب رقم الورقة التي وقّعها المندوب");
      await repayFromDeposit(tx, actor, row, part, { paper, note });
      return shrink(tx, actor, row, part, note, "covers_debt");
  }
}

/** ظهر من دفع بعد أن صارت الأمانة للشركة: تعود أمانة، وتُفتح قضيتها لتُعاد إليه */
export async function returnUnclaimed(tx: Tx, actor: Actor, row: CaseRow, note: string) {
  await post(tx, actor, row, note, "deposit_reopened", [
    { account: "customer_deposit", branchId: row.branchId, change: row.value },
    { account: "compensation_recovery", branchId: row.branchId, change: -row.value },
  ]);
  await saveCase(tx, row.id, { returnApprovedBy: null });
  await reopen(tx, actor, row, note);
}

/** نقص إقفاله هو هذا المبلغ نفسه، فيسقط أولاً. وما بقي عمولة خُصمت من نقد لم يُقبض */
async function neverCollected(tx: Tx, actor: Actor, row: CaseRow, part: number, note: string) {
  const { closingId, commission } = await countedWith(tx, row);
  const shortage = await shortageOf(tx, closingId);
  const left = shortage === undefined ? 0 : missingFrom(shortage);
  const fromShortage = Math.min(part, left);
  const fromCommission = Math.min(part - fromShortage, commission);
  if (fromShortage + fromCommission < part) {
    const most = left + commission;
    throw invalidField(
      "amount",
      `نقص نقده وعمولته ${most.toLocaleString("en")} د.ع فقط، فالباقي قُبض ووصل`,
    );
  }
  if (shortage && fromShortage > 0) {
    await coverShortage(tx, actor, shortage, fromShortage, note);
    await post(tx, actor, row, note, "never_collected", [
      { account: "customer_deposit", branchId: row.branchId, change: -fromShortage },
      { account: "difference", userId: ownerOf(shortage), change: -fromShortage },
    ]);
  }
  if (fromCommission > 0) {
    await post(tx, actor, row, note, "never_collected", [
      { account: "customer_deposit", branchId: row.branchId, change: -fromCommission },
      { account: "commission_expense", branchId: row.branchId, change: -fromCommission },
    ]);
  }
}

/** جزء من النقص عُرف سببه، فلا يبقى على صاحبه ولو أُغلقت قضيته */
export async function coverShortage(
  tx: Tx,
  actor: Actor,
  row: CaseRow,
  part: number,
  note: string,
): Promise<void> {
  if (!row.closedAt) return cutShortage(tx, actor, row, part, note);
  await reopenShortage(tx, actor, row, part, note);
  await addEvent(tx, row.id, "decided", actor, note);
}

/** قضية نقص ما زالت مفتوحة تصغر، وتُغلق إذا لم يبق منها شيء */
async function cutShortage(tx: Tx, actor: Actor, row: CaseRow, part: number, note: string) {
  if (part < row.value) {
    if (isBeingCharged(row)) {
      throw new AppError(409, "being_charged", "اقتُرح خصم على موظف بهذا النقص. احسمه أولاً");
    }
    await saveCase(tx, row.id, { value: row.value - part });
    await addEvent(tx, row.id, "decided", actor, note);
    return;
  }
  await relieve(tx, row.id, part, actor, note);
  await closeCase(tx, row, { outcome: "never_collected", actor, note });
}

/** ما حُسم من الأمانة يخرج منها، وما بقي ينتظر قراراً آخر */
async function shrink(
  tx: Tx,
  actor: Actor,
  row: CaseRow,
  part: number,
  note: string,
  outcome: CaseOutcome,
): Promise<void> {
  if (part === row.value) return closeCase(tx, row, { outcome, actor, note });
  await saveCase(tx, row.id, { value: row.value - part });
  await addEvent(tx, row.id, "decided", actor, note);
}

/** الإقفال الذي حُسب فيه نقد هذه الشحنة، وما خُصم له عنها من عمولة */
async function countedWith(tx: Tx, { shipmentId, openedAt }: CaseRow) {
  if (shipmentId === null) throw new Error("only a delivery leaves such a deposit");
  return elevated(tx, async () => {
    const due = onlyRow(
      await tx
        .select({
          closingId: merchantDues.closingId,
          commission: merchantDues.commission,
          isStanding: deliveryStands(tx),
        })
        .from(merchantDues)
        .where(
          and(
            eq(merchantDues.shipmentId, shipmentId),
            eq(merchantDues.kind, "delivery"),
            // التسليم الذي تركها، لا ما بعده. وما سلّمته شركة توصيل قد لا يكون نقدها وصل.
            // الدقيقة لقضية فُتحت مع التسليم نفسه، فوقتاهما متقاربان
            lte(merchantDues.at, new Date(openedAt.getTime() + 60_000)),
          ),
        )
        .orderBy(desc(merchantDues.id))
        .limit(1),
    );
    // رجعت قطعة أو قُبضت زيادة، والتوصيل تم: عمولته له كلها
    if (due.isStanding) return { isStanding: true, closingId: due.closingId, commission: 0 };
    // ما أُلغي من عمولته مع التسليم، أو حُسم من قبل، لم يأخذه
    const { rows } = await tx.execute<{ undone: string }>(sql`
      select coalesce(sum(l.amount), 0) as undone
      from ledger_entries e join ledger_lines l on l.entry_id = e.id and l.at = e.at
        join accounts a on a.id = l.account_id
      where a.kind = 'commission_expense'
        and e.shipment_id = ${shipmentId} and e.kind in ('delivery_cancelled', 'never_collected')`);
    return {
      isStanding: false,
      closingId: due.closingId,
      commission: Math.max(0, due.commission + Number(onlyRow(rows).undone)),
    };
  });
}

async function shortageOf(tx: Tx, closingId: number | null): Promise<CaseRow | undefined> {
  if (closingId === null) return undefined;
  const [found] = await elevated(tx, () =>
    tx
      .select({ id: cases.id })
      .from(cases)
      .where(and(eq(cases.closingId, closingId), eq(cases.kind, "cash_shortage"))),
  );
  return found && lockCase(tx, found.id);
}

/** ما لم يصل من نقدها ولم يُفسَّر بعد */
export const missingFrom = ({ closedAt, outcome, value, lateCash }: CaseRow): number => {
  if (closedAt === null) return value;
  return outcome === "company_bears" || outcome === "employee_bears" ? value - lateCash : 0;
};

function ownerOf({ id, heldById }: CaseRow): string {
  if (heldById === null) throw new Error(`shortage ${id} is on no one`);
  return heldById;
}

const post = (
  tx: Tx,
  actor: Actor,
  row: CaseRow,
  note: string,
  kind: EntryKind,
  lines: Line[],
): Promise<void> =>
  postEntry(tx, {
    kind,
    at: new Date(),
    branchId: row.branchId,
    actor,
    documentId: row.id,
    ...(row.shipmentId === null ? {} : { shipmentId: row.shipmentId }),
    lines,
    note,
  });
