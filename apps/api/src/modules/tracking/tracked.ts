/** الشحنة التي يفتحها رابط الزبون، وتأكيد أن من يكتب هو صاحبها */
import { TRACK_TRIES } from "@dahab/shared";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipments, trackingLinks } from "../../db/schema/index.ts";
import type { Actor, RequestMeta, Signer } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { printsSecondPhone } from "../labels/label-data.ts";
import { lockShipment, SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";

/** لا حساب له، فكل ما يفعله يُكتب بهذا الاسم */
export const signerOf = ({ recipientName }: ShipmentRow): Signer => ({
  id: null,
  fullName: recipientName ?? "الزبون",
});

/** القاعدة لا تريه إلا شحنة رابطه. ما بعدها يُقرأ بصلاحية النظام، ولهذه الشحنة وحدها */
export function readTracked<T>(
  db: Db,
  token: string,
  run: (tx: Tx, row: ShipmentRow) => Promise<T>,
): Promise<T> {
  return db.asCustomer(token, async (tx) => {
    const row = await findTracked(tx, token);
    return elevated(tx, () => run(tx, row));
  });
}

/** يقفلها كما في بقية الأقسام */
export const changeTracked = <T>(
  db: Db,
  token: string,
  run: (tx: Tx, row: ShipmentRow) => Promise<T>,
): Promise<T> =>
  readTracked(db, token, async (tx, { id }) => {
    const rows = await tx.select().from(shipments).where(eq(shipments.id, id)).for(SHIPMENT_LOCK);
    return run(tx, onlyRow(rows));
  });

async function findTracked(tx: Tx, token: string): Promise<ShipmentRow> {
  const [row] = await tx.select().from(shipments).where(eq(shipments.trackingToken, token));
  if (!row) throw notFound("الشحنة");
  return row;
}

/**
 * يؤكد آخر أربعة أرقام من هاتفه. المحاولة تُعد قبل المقارنة وفي معاملة وحدها،
 * فلا يمحوها الخطأ، ولا تمر عشرات منها معاً.
 */
export async function assertOwner(db: Db, token: string, digits: string): Promise<void> {
  const left = await readTracked(db, token, async (tx, row) => {
    const [tried] = await tx
      .insert(trackingLinks)
      .values({ shipmentId: row.id, wrongTries: 1 })
      .onConflictDoUpdate({
        target: trackingLinks.shipmentId,
        set: { wrongTries: sql`${trackingLinks.wrongTries} + 1` },
        setWhere: lt(trackingLinks.wrongTries, TRACK_TRIES),
      })
      .returning({ count: trackingLinks.wrongTries });
    if (!tried) return 0;
    // المطبوع على الملصق يراه كل من حملها، فلا يثبت أنه صاحبها
    const isPrinted =
      row.recipientPhone2 !== null && (await printsSecondPhone(tx, row.originBranchId));
    const phones = isPrinted ? [row.recipientPhone] : [row.recipientPhone, row.recipientPhone2];
    const isRight = phones.some((phone) => phone?.endsWith(digits));
    if (!isRight) return TRACK_TRIES - tried.count;
    await tx
      .update(trackingLinks)
      .set({ wrongTries: 0 })
      .where(eq(trackingLinks.shipmentId, row.id));
    return null;
  });
  if (left === null) return;
  if (left === 0) {
    throw new AppError(
      403,
      "link_stopped",
      `كُتبت أرقام خاطئة ${TRACK_TRIES} مرات. اتصل بنا لنتأكد منك ونفتحه لك`,
    );
  }
  throw invalidField("digits", `الأرقام لا تطابق. ${TRIES_LEFT[left] ?? `بقيت ${left} محاولات`}`);
}

/** لمن يرى الشحنة من موظفينا */
export const isLinkStopped = async (tx: Tx, shipmentId: number): Promise<boolean> =>
  (await elevated(tx, () =>
    tx.$count(
      trackingLinks,
      and(eq(trackingLinks.shipmentId, shipmentId), gte(trackingLinks.wrongTries, TRACK_TRIES)),
    ),
  )) > 0;

/** تأكد موظف من صاحبها، فيكتب الأرقام من جديد */
export const reopenLink = (db: Db, actor: Actor, number: string, meta: RequestMeta) =>
  db.asActor(actor, async (tx) => {
    const row = await lockShipment(tx, actor, number);
    if (!(await isLinkStopped(tx, row.id))) return;
    await elevated(tx, () =>
      tx.update(trackingLinks).set({ wrongTries: 0 }).where(eq(trackingLinks.shipmentId, row.id)),
    );
    await writeAudit(tx, meta, {
      actor,
      action: "shipment.link_reopened",
      entity: { id: number, label: number },
      branchId: actor.branchId,
    });
  });

const TRIES_LEFT: Record<number, string> = { 1: "بقيت محاولة واحدة", 2: "بقيت محاولتان" };
