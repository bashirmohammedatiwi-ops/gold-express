/** ما بقي عند التاجر قبل أن يأتي المندوب: يُبقي بعضه عنده، ويسجل أن ملصقاته طُبعت */
import { type AuditAction, counted, holdBackBody, labelsPrintedBody } from "@dahab/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { handoverItems, shipments } from "../../db/schema/index.ts";
import { metaOf } from "../../http/guards.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import { type App, done, ok } from "../../http/module.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { shipmentsOfMember } from "../../lib/scope.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";
import { PRINTERS } from "./own-shipment-view.ts";

export function readyShipmentRoutes(app: App, db: Db): void {
  const prepares = allowMember(...PRINTERS);
  app.post(
    "/api/merchant-app/hold-back",
    { onRequest: prepares, schema: { body: holdBackBody, response: { 200: ok } } },
    async (request) => {
      const { numbers, isHeldBack } = request.body;
      const member = memberOf(request);
      await db.asMember(member, (tx) => holdBack(tx, member, numbers, isHeldBack, metaOf(request)));
      return done;
    },
  );
  app.post(
    "/api/merchant-app/labels/printed",
    { onRequest: prepares, schema: { body: labelsPrintedBody, response: { 200: ok } } },
    async (request) => {
      const member = memberOf(request);
      await db.asMember(member, (tx) =>
        markPrinted(tx, member, request.body.numbers, metaOf(request)),
      );
      return done;
    },
  );
}

async function holdBack(
  tx: Tx,
  member: Member,
  numbers: readonly string[],
  isHeldBack: boolean,
  meta: RequestMeta,
): Promise<void> {
  const { ready, moved } = await lockReady(tx, member, numbers);
  // يظن أنها بقيت عنده وهي معنا، فيُقال له
  if (moved > 0) {
    throw new AppError(409, "already_picked_up", "تحرك بعض هذه الطلبات. حدّث القائمة وأعد الاختيار");
  }
  if (isHeldBack && (await isBeingCounted(tx, ready))) {
    throw new AppError(409, "in_handover", "عدّ المندوب أحدها الآن. اطلب منه أن يخرجه من العدد");
  }
  const changing = ready.filter((row) => (row.heldBackAt !== null) !== isHeldBack);
  await mark(tx, member, changing, { heldBackAt: isHeldBack ? new Date() : null }, meta, {
    action: isHeldBack ? "own_shipment.held_back" : "own_shipment.released",
  });
}

/** ما استلمناه بين الطباعة والجواب لا يهم ملصقه، فلا يُرفض الباقي بسببه */
async function markPrinted(
  tx: Tx,
  member: Member,
  numbers: readonly string[],
  meta: RequestMeta,
): Promise<void> {
  const { ready } = await lockReady(tx, member, numbers);
  const fresh = ready.filter((row) => row.labelPrintedAt === null);
  await mark(tx, member, fresh, { labelPrintedAt: new Date() }, meta, {
    action: "own_shipment.labels_printed",
  });
}

/** القاعدة لا تقفل للتاجر إلا ما لم نستلمه. رقم ليس له يُرفض كله */
async function lockReady(tx: Tx, member: Member, asked: readonly string[]) {
  const numbers = [...new Set(asked)];
  const mine = and(inArray(shipments.number, numbers), shipmentsOfMember(member));
  const rows = await tx
    .select()
    .from(shipments)
    .where(mine)
    .orderBy(asc(shipments.id))
    .for(SHIPMENT_LOCK);
  const ready = rows.filter(({ status }) => status === "new");
  const moved = numbers.length - ready.length;
  if (moved > 0 && (await tx.$count(shipments, mine)) < numbers.length) {
    throw notFound("بعض الشحنات");
  }
  return { ready, moved };
}

const isBeingCounted = (tx: Tx, rows: readonly ShipmentRow[]): Promise<boolean> =>
  elevated(
    tx,
    async () =>
      (await tx.$count(
        handoverItems,
        and(
          inArray(
            handoverItems.shipmentId,
            rows.map(({ id }) => id),
          ),
          eq(handoverItems.isOpen, true),
        ),
      )) > 0,
  );

async function mark(
  tx: Tx,
  member: Member,
  rows: readonly ShipmentRow[],
  patch: Partial<Pick<ShipmentRow, "heldBackAt" | "labelPrintedAt">>,
  meta: RequestMeta,
  { action }: { action: AuditAction },
): Promise<void> {
  const [first] = rows;
  if (!first) return;
  await tx
    .update(shipments)
    .set(patch)
    .where(
      inArray(
        shipments.id,
        rows.map(({ id }) => id),
      ),
    );
  const { merchantId, branchId } = member;
  await writeAudit(tx, meta, {
    ...{ actor: null, member, merchantId, branchId, action },
    entity: {
      id: first.number,
      label:
        rows.length === 1
          ? (first.recipientName ?? first.number)
          : counted(rows.length, "shipment"),
    },
    after: { numbers: rows.map(({ number }) => number).join("، ") },
  });
}
