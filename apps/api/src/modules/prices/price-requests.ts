/** سعر قائمة تحت الحد: يُحفظ طلباً، ولا يسري إلا إذا وافق عليه شخص ثانٍ من الإدارة العامة */
import {
  type decisionBody,
  GOVERNORATES,
  type PriceRequest,
  type priceSetBody,
} from "@dahab/shared";
import { asc, eq, getTableColumns, sql } from "drizzle-orm";
import type { z } from "zod";
import { onlyRow, type Tx } from "../../db/client.ts";
import { priceLists, priceRequests, type prices } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { zoneName } from "../areas/areas.service.ts";
import { branchName } from "../organization/branches.service.ts";

type Target = Pick<
  typeof prices.$inferSelect,
  "originBranchId" | "governorate" | "isCenter" | "fee" | "effectiveFrom"
>;
type NewRequest = Omit<z.output<typeof priceSetBody>, "priceListId" | "fee" | "effectiveFrom"> & {
  priceListId: number;
  fee: number;
  effectiveFrom: Date;
};

export const describePrice = async (tx: Tx, price: Target) => ({
  governorate: GOVERNORATES[price.governorate],
  center: zoneName(price.isCenter),
  origin: price.originBranchId
    ? await branchName(tx, price.originBranchId, "originBranchId")
    : "كل الفروع",
  fee: price.fee ?? "أُنهي السعر",
  effectiveFrom: price.effectiveFrom.toISOString(),
});

export async function isBelowFloor(
  tx: Tx,
  { originBranchId, governorate, isCenter, fee }: Omit<NewRequest, "priceListId" | "effectiveFrom">,
): Promise<boolean> {
  const { rows } = await tx.execute<{ below: boolean }>(sql`
    select is_below_floor(${originBranchId}::int, ${governorate}, ${isCenter}, ${fee}) as below`);
  return onlyRow(rows).below;
}

export async function requestPrice(
  tx: Tx,
  actor: Actor,
  price: NewRequest,
  meta: RequestMeta,
): Promise<{ id: number; waits: true }> {
  const row = onlyRow(
    await tx
      .insert(priceRequests)
      .values({ ...price, preparedBy: actor.id, preparedByName: actor.fullName })
      .returning(),
  );
  await writeAudit(tx, meta, {
    actor,
    action: "price.requested",
    entity: { id: row.id, label: await listName(tx, row.priceListId) },
    after: await describePrice(tx, row),
  });
  return { id: row.id, waits: true };
}

export async function pendingPrices(tx: Tx, actor: Actor): Promise<PriceRequest[]> {
  const rows = await tx
    .select({
      ...getTableColumns(priceRequests),
      priceListName: priceLists.name,
      originBranchName: branchNameOf(priceRequests.originBranchId),
    })
    .from(priceRequests)
    .innerJoin(priceLists, eq(priceLists.id, priceRequests.priceListId))
    .where(eq(priceRequests.status, "pending"))
    .orderBy(asc(priceRequests.id));
  return rows.map((row) => ({
    id: row.id,
    priceListId: row.priceListId,
    priceListName: row.priceListName,
    originBranchId: row.originBranchId,
    originBranchName: row.originBranchName,
    governorate: row.governorate,
    isCenter: row.isCenter,
    fee: row.fee,
    effectiveFrom: row.effectiveFrom.toISOString(),
    preparedByName: row.preparedByName,
    preparedAt: row.preparedAt.toISOString(),
    isMine: row.preparedBy === actor.id,
  }));
}

/** من أعدّه يستطيع سحبه، ولا يوافق عليه */
export async function decideRequest(
  tx: Tx,
  actor: Actor,
  id: number,
  { approve, note }: z.output<typeof decisionBody>,
  meta: RequestMeta,
) {
  const [request] = await tx
    .select()
    .from(priceRequests)
    .where(eq(priceRequests.id, id))
    .for("update");
  if (!request) throw notFound("الطلب");
  if (request.status !== "pending") throw new AppError(409, "already_decided", "بُتّ في هذا الطلب");
  if (approve && request.preparedBy === actor.id) throw forbidden("يوافق عليه شخص غير من طلبه");
  if (!approve && note === null) throw invalidField("note", "اكتب سبب الرفض");
  await tx
    .update(priceRequests)
    .set({
      status: approve ? "approved" : "rejected",
      decidedBy: actor.id,
      decidedAt: new Date(),
      decisionNote: note,
    })
    .where(eq(priceRequests.id, id));
  await writeAudit(tx, meta, {
    actor,
    action: approve ? "price.approved" : "price.rejected",
    entity: { id, label: await listName(tx, request.priceListId) },
    after: { ...(await describePrice(tx, request)), ...(note ? { note } : {}) },
  });
  return request;
}

async function listName(tx: Tx, id: number): Promise<string> {
  const [list] = await tx
    .select({ name: priceLists.name })
    .from(priceLists)
    .where(eq(priceLists.id, id));
  if (!list) throw invalidField("priceListId", "القائمة غير موجودة");
  return list.name;
}
