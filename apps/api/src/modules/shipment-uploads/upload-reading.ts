/** ما في كل سطر: شحنة جاهزة، أو سبب رفضها، أو شك أنها مكررة */
import {
  NO_GOODS_VALUE,
  needsGoodsValue,
  readUploadRow,
  UPLOAD_FIELDS,
  type UploadColumns,
  type UploadFixes,
  type UploadTable,
} from "@dahab/shared";
import { and, eq, gt, inArray, isNotNull, notInArray, or, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipments, shipmentUploadRows } from "../../db/schema/index.ts";
import type { UploadedFields } from "../../db/schema/shipment-uploads.ts";
import { sameStore } from "../../lib/scope.ts";
import { knownAreas, NOT_SERVED } from "../areas/open-areas.ts";
import { findArea, isUnserved, learnedAreas } from "../areas/written-area.ts";
import { goodsAskedAt } from "../shipments/goods-rule.ts";

type Row = Pick<
  typeof shipmentUploadRows.$inferInsert,
  "line" | "cells" | "fields" | "problem" | "doubt"
>;
interface Owner {
  merchantId: number;
  storeId: number | null;
}
const NO_VALUE = `${UPLOAD_FIELDS.value}: ${NO_GOODS_VALUE}`;

export async function readRows(
  tx: Tx,
  owner: Owner & { branchId: number },
  rows: (UploadTable["rows"][number] & { fixes: UploadFixes | null })[],
  { columns, inThousands }: { columns: UploadColumns; inThousands: boolean },
): Promise<Row[]> {
  const areas = await knownAreas(tx);
  const learned = await learnedAreas(tx, owner.merchantId);
  const asked = await goodsAskedAt(tx, owner.branchId);
  const read = rows.map(({ line, cells, fixes }): Row => {
    const { shipment, problem } = readUploadRow(cells, columns, inThousands, fixes);
    if (!shipment) return { line, cells, fields: null, problem };
    const { area, ...fields } = shipment;
    if (fields.declaredValue === null && needsGoodsValue(asked, fields)) {
      return { line, cells, fields: null, problem: NO_VALUE };
    }
    const { governorate: province, address } = fields;
    const place = findArea({ province, area, address }, areas, learned);
    if (isUnserved(areas, place.areaId)) return { line, cells, fields: null, problem: NOT_SERVED };
    return { line, cells, fields: { ...fields, ...place }, problem: null };
  });
  const seen = await seenBefore(tx, owner, read);
  return read.map((row) => ({ ...row, ...seen(row) }));
}

/** رفع ملف الأمس بعد إضافة طلبات اليوم إليه عمل معتاد، فيُسأل عما تكرر */
const TWIN_DAYS = 7;
const isRecent = gt(shipments.createdAt, sql`now() - make_interval(days => ${TWIN_DAYS})`);
const twinKey = (phone: string, amount: number) => `${phone} ${amount}`;

const alikeIn = (place: string) => `الهاتف والمبلغ نفسهما في ${place}`;

/**
 * الشك وقت الإنشاء: بين قراءة الملف وإنشائه قد تُنشأ الشحنة نفسها من ملف ثانٍ أو من هاتف
 * آخر. القفل يجعل من يصل ثانياً يرى ما أنشأه الأول. وأسطر ملفه نفسه شُك فيها عند قراءتها.
 */
export async function doubtNow(
  tx: Tx,
  { id, merchantId }: Owner & { id: number },
  { recipientPhone: phone, codAmount: amount }: UploadedFields,
): Promise<string | null> {
  const key = `${merchantId} ${twinKey(phone, amount)}`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  const ofThisFile = tx
    .select({ number: shipmentUploadRows.number })
    .from(shipmentUploadRows)
    .where(and(eq(shipmentUploadRows.uploadId, id), isNotNull(shipmentUploadRows.number)));
  const [twin] = await elevated(tx, () =>
    tx
      .select({ number: shipments.number })
      .from(shipments)
      .where(
        and(
          eq(shipments.merchantId, merchantId),
          eq(shipments.recipientPhone, phone),
          eq(shipments.codAmount, amount),
          isRecent,
          notInArray(shipments.number, ofThisFile),
        ),
      )
      .limit(1),
  );
  return twin ? alikeIn(`الشحنة ${twin.number}`) : null;
}

/**
 * رقم طلب مستعمل يُرفض، لأن الرقم للشحنة وحدها. أما الهاتف والمبلغ نفسهما فقد يكونان
 * طلباً ثانياً حقيقياً، فيقرر التاجر
 */
async function seenBefore(tx: Tx, { merchantId, storeId }: Owner, rows: readonly Row[]) {
  const fields = rows.flatMap((row) => row.fields ?? []);
  const references = fields.flatMap(({ reference }) => reference ?? []);
  const phones = [...new Set(fields.map(({ recipientPhone }) => recipientPhone))];
  // موظف متجر لا يرى شحنات غيره، والتكرار يُعرف بها
  const before = await elevated(tx, () =>
    tx
      .select({
        number: shipments.number,
        reference: shipments.reference,
        phone: shipments.recipientPhone,
        amount: shipments.codAmount,
        isSameStore: sql<boolean>`${sameStore(shipments.storeId, storeId)}`,
      })
      .from(shipments)
      .where(
        and(
          eq(shipments.merchantId, merchantId),
          or(
            and(inArray(shipments.reference, references), sameStore(shipments.storeId, storeId)),
            and(inArray(shipments.recipientPhone, phones), isRecent),
          ),
        ),
      ),
  );
  const ofReference = new Map(
    before.flatMap(({ isSameStore, reference, number }) =>
      isSameStore && reference !== null ? [[reference, `الشحنة ${number}`]] : [],
    ),
  );
  const ofTwin = new Map(
    before.map(({ phone, amount, number }) => [twinKey(phone, amount), `الشحنة ${number}`]),
  );
  return ({ line, fields: row }: Row): Partial<Row> => {
    if (!row) return {};
    const twin = twinKey(row.recipientPhone, row.codAmount);
    const same = row.reference === null ? undefined : ofReference.get(row.reference);
    const alike = ofTwin.get(twin);
    if (row.reference !== null && !same) ofReference.set(row.reference, `السطر ${line}`);
    if (same) return { problem: `رقم الطلب ${row.reference} مستعمل في ${same}` };
    if (!alike) ofTwin.set(twin, `السطر ${line}`);
    return alike ? { doubt: alikeIn(alike) } : {};
  };
}
