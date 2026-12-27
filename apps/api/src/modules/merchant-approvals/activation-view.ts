/** التفعيل كما يقرؤه الفرع والإدارة */
import type { Activation, ActivationState } from "@dahab/shared";
import { and, desc, eq, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import {
  auditLog,
  branches,
  merchantActivations,
  merchants,
  photos,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { photoOf } from "../photos/photo-links.ts";
import { triesOf } from "./calls.ts";

type ActivationRow = typeof merchantActivations.$inferSelect;

export const IS_OPEN_ACTIVATION = isNull(merchantActivations.decidedAt);
/** وصلت ورقته، وبقي أن نتصل بالتاجر */
export const WAITS_FOR_OFFICE = and(IS_OPEN_ACTIVATION, isNotNull(merchantActivations.sentAt));

export function stateOf({
  isApproved,
  sentAt,
  setUpAt,
}: Pick<ActivationRow, "isApproved" | "sentAt" | "setUpAt">): ActivationState {
  if (isApproved !== null) return isApproved ? "approved" : "refused";
  if (sentAt) return "sent";
  return setUpAt ? "set_up" : "started";
}

/** من بدأه أو أرفق ورقته لا يكون هو من يتأكد منه */
export const isBy = ({ id }: Actor, row: Pick<ActivationRow, "startedBy" | "sentBy">): boolean =>
  id === row.startedBy || id === row.sentBy;

/** رقم العقد قد يكون غيّره موظف قبل التفعيل بيوم. من يتصل به يعرف ذلك قبل الاتصال */
const PHONE_CHANGE = sql<{ byName: string | null; at: string } | null>`(
  select json_build_object('byName', a.actor_name, 'at', a.at) from ${auditLog} a
  where a.entity_id = ${merchants.id}::text and a.action = 'merchant.updated' and a.after ? 'phone'
  order by a.id desc limit 1)`;

export async function readActivations(
  tx: Tx,
  actor: Actor,
  { where, order, limit }: { where: SQL | undefined; order: SQL[]; limit: number },
): Promise<Activation[]> {
  const rows = await tx
    .select({
      ...{ row: merchantActivations, merchantName: merchants.name, branchName: branches.name },
      branchId: merchants.branchId,
      phoneChange: PHONE_CHANGE,
      photo: { id: photos.id, takenAt: photos.takenAt, sentAt: photos.sentAt },
    })
    .from(merchantActivations)
    .innerJoin(merchants, eq(merchants.id, merchantActivations.merchantId))
    .innerJoin(branches, eq(branches.id, merchants.branchId))
    .leftJoin(photos, eq(photos.id, merchantActivations.photoId))
    .where(where)
    .orderBy(...order)
    .limit(limit);
  return rows.map(({ row, photo, ...rest }) => ({
    ...{ id: row.id, merchantId: row.merchantId, ...rest },
    state: stateOf(row),
    ...{ phone: row.phone, contractPhone: row.contractPhone },
    ...{ startedByName: row.startedByName, startedAt: row.startedAt.toISOString() },
    photo: photo && photoOf(photo),
    ...triesOf(row),
    isMine: isBy(actor, row),
    ...{ decidedByName: row.decidedByName, note: row.note },
    decidedAt: row.decidedAt?.toISOString() ?? null,
  }));
}

export async function activationAt(tx: Tx, actor: Actor, id: number): Promise<Activation> {
  const [found] = await readActivations(tx, actor, {
    where: eq(merchantActivations.id, id),
    order: [desc(merchantActivations.id)],
    limit: 1,
  });
  if (!found) throw notFound("التفعيل");
  return found;
}

export const logActivation = (
  tx: Tx,
  meta: RequestMeta,
  actor: Actor,
  { id, merchantId, merchantName, branchId, phone, contractPhone }: Activation,
  action: "activation.started" | "activation.sent" | "activation.approved" | "activation.refused",
  what: { note?: string } = {},
) =>
  writeAudit(tx, meta, {
    ...{ actor, action, merchantId, branchId },
    entity: { id: merchantId, label: merchantName },
    after: { activation: id, phone, contractPhone, ...what },
  });
