/** ما في كل سطر: شحنة جاهزة، أو سبب رفضها، أو شك أنها مكررة */
import { readUploadRow, type UploadColumns, type UploadTable } from "@dahab/shared";
import { and, eq, gt, inArray, or, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipments, type shipmentUploadRows } from "../../db/schema/index.ts";
import { sameStore } from "../../lib/scope.ts";
import { openAreas } from "../areas/open-areas.ts";
import { findArea, learnedAreas } from "../areas/written-area.ts";

type Row = Pick<
  typeof shipmentUploadRows.$inferInsert,
  "line" | "cells" | "fields" | "problem" | "doubt"
>;
interface Owner {
  merchantId: number;
  storeId: number | null;
}

export async function readRows(
  tx: Tx,
  owner: Owner,
  rows: UploadTable["rows"],
  { columns, inThousands }: { columns: UploadColumns; inThousands: boolean },
): Promise<Row[]> {
  const areas = await openAreas(tx);
  const learned = await learnedAreas(tx, owner.merchantId);
  const read = rows.map(({ line, cells }): Row => {
    const { shipment, problem } = readUploadRow(cells, columns, inThousands);
    if (!shipment) return { line, cells, fields: null, problem };
    const { area, ...fields } = shipment;
    const { governorate: province, address } = fields;
    const place = findArea({ province, area, address }, areas, learned);
    return { line, cells, fields: { ...fields, ...place }, problem: null };
  });
  const seen = await seenBefore(tx, owner, read);
  return read.map((row) => ({ ...row, ...seen(row) }));
}

/** رفع ملف الأمس بعد إضافة طلبات اليوم إليه عمل معتاد، فيُسأل عما تكرر */
const TWIN_DAYS = 7;
const twinKey = (phone: string, amount: number) => `${phone} ${amount}`;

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
            and(
              inArray(shipments.recipientPhone, phones),
              gt(shipments.createdAt, sql`now() - make_interval(days => ${TWIN_DAYS})`),
            ),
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
    return alike ? { doubt: `الهاتف والمبلغ نفسهما في ${alike}` } : {};
  };
}
