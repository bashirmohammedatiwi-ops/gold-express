import { shipmentNumber } from "@dahab/shared";
import { and, asc, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { blankLabels, merchants } from "../../db/schema/index.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { senderOf } from "../shipments/new-shipment.ts";

export function requireIssuer(member: Member) {
  if (member.job !== "owner" && member.job !== "store_manager") {
    throw forbidden("إصدار دفاتر الملصقات لصاحب الحساب ومدير المتجر");
  }
}

async function fromStore(tx: Tx, member: Member, storeId: number | null) {
  if (storeId !== null && !member.allStores && !member.storeIds.includes(storeId)) {
    throw invalidField("storeId", "اختر متجراً من متاجرك");
  }
  const merchantId = member.merchantId;
  return senderOf(tx, eq(merchants.id, merchantId), { merchantId, storeId });
}

const batchRows = (tx: Tx, member: Member, batch: string) =>
  tx
    .select()
    .from(blankLabels)
    .where(
      and(
        eq(blankLabels.issuedBy, member.id),
        eq(blankLabels.merchantId, member.merchantId),
        eq(blankLabels.batch, batch),
      ),
    )
    .orderBy(asc(blankLabels.number));

export async function issueLabels(
  tx: Tx,
  member: Member,
  { requestId, storeId, count }: { requestId: string; storeId: number | null; count: number },
) {
  requireIssuer(member);
  await fromStore(tx, member, storeId);
  // إعادة طلب الإصدار بعد انقطاع الاتصال تعيد الدفعة نفسها ولو تزامن الطلبان.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('blank_labels'), hashtext(${requestId}))`,
  );
  const previous = await batchRows(tx, member, requestId);
  if (previous.length) {
    if (previous.length !== count || previous.some((row) => row.storeId !== storeId)) {
      throw new AppError(409, "batch_changed", "تغيّر العدد أو المتجر. ابدأ دفعة جديدة");
    }
    return { numbers: previous.map((row) => row.number) };
  }
  const { rows } = await tx.execute<{ n: string }>(
    sql`select nextval('shipment_number_seq') as n from generate_series(1, ${count}::int)`,
  );
  const numbers = rows.map((row) => shipmentNumber(Number(row.n))).sort();
  await tx.insert(blankLabels).values(
    numbers.map((number) => ({
      number,
      batch: requestId,
      storeId,
      issuedBy: member.id,
      merchantId: member.merchantId,
    })),
  );
  return { numbers };
}

/** المصدِر لا يسترجع ملف دفعة زميله، حتى عندما يعملان في المتجر نفسه. */
const SHOWN_BATCHES = 20;
/** أكثر ما في دفعة واحدة */
export const MOST_IN_BATCH = 100;
export async function recentBatches(tx: Tx, member: Member, storeId: number | null) {
  requireIssuer(member);
  await fromStore(tx, member, storeId);
  const scope = and(
    eq(blankLabels.issuedBy, member.id),
    eq(blankLabels.merchantId, member.merchantId),
    storeId === null ? isNull(blankLabels.storeId) : eq(blankLabels.storeId, storeId),
  );
  // آخر الدفعات كلها في آخر الملصقات، فلا يُقرأ ما طبعه منذ سنة
  const latest = tx
    .select({
      batch: blankLabels.batch,
      createdAt: blankLabels.createdAt,
      usedAt: blankLabels.usedAt,
    })
    .from(blankLabels)
    .where(scope)
    .orderBy(desc(blankLabels.createdAt), desc(blankLabels.batch))
    .limit(SHOWN_BATCHES * MOST_IN_BATCH)
    .as("latest");
  const found = await tx
    .select({
      requestId: latest.batch,
      createdAt: latest.createdAt,
      count: count(),
      used: count(latest.usedAt),
    })
    .from(latest)
    .groupBy(latest.batch, latest.createdAt)
    .orderBy(desc(latest.createdAt), desc(latest.batch))
    .limit(SHOWN_BATCHES);
  return {
    batches: found.map(({ requestId, createdAt, count, used }) => ({
      requestId,
      createdAt: createdAt.toISOString(),
      count,
      remaining: count - used,
    })),
  };
}

export async function sheetOf(tx: Tx, member: Member, batch: string) {
  requireIssuer(member);
  const rows = await batchRows(tx, member, batch);
  if (!rows[0]) throw notFound("دفعة الملصقات");
  // تبقى صلاحية المتجر مطلوبة حتى لو لم يُكتب اسمه على الملصق.
  await fromStore(tx, member, rows[0].storeId);
  // لا نخرج ورقة ثانية لرقم صار على طرد.
  const unused = rows.filter((row) => row.usedAt === null);
  if (!unused.length) throw new AppError(409, "empty_batch", "استُعملت جميع ملصقات هذه الدفعة");
  return { numbers: unused.map((row) => row.number) };
}

export async function checkLabel(
  tx: Tx,
  member: Member,
  storeId: number | null,
  number: string,
  use = false,
) {
  if (!use) await fromStore(tx, member, storeId);
  const where = and(
    eq(blankLabels.number, number),
    eq(blankLabels.merchantId, member.merchantId),
    storeId === null ? isNull(blankLabels.storeId) : eq(blankLabels.storeId, storeId),
    isNull(blankLabels.usedAt),
  );
  // حجز الرقم وإنشاء الشحنة في المعاملة نفسها. التراجع عند رفض أي حقل يعيد الورقة.
  const [found] = use
    ? await tx
        .update(blankLabels)
        .set({ usedAt: new Date() })
        .where(where)
        .returning({ number: blankLabels.number })
    : await tx.select({ number: blankLabels.number }).from(blankLabels).where(where);
  if (!found)
    throw new AppError(
      409,
      "label_unavailable",
      "الملصق غير متاح لهذا المتجر أو استُعمل من قبل. راجع الرقم والمتجر",
    );
  return found;
}
