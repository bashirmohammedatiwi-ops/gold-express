/** لمن الإعلان: المكان ضمن نطاق كاتبه، ثم التجار منه، ثم من يقرؤه منهم وهواتفهم */
import type { AudienceBody, AudienceCount } from "@dahab/shared";
import { and, asc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  type announcements,
  branches,
  carriers,
  merchantMembers,
  merchants,
  messageStops,
  regions,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope, branchIdsOfRegion } from "../../lib/scope.ts";

type Row = typeof announcements.$inferSelect;
type Target = Pick<Row, "regionId" | "branchId" | "audience" | "merchantIds" | "byPhone">;

/** لا يعلن أحد لتجار خارج نطاقه، ولو لم يختر مكاناً */
export async function placed(tx: Tx, actor: Actor, body: AudienceBody): Promise<Target> {
  const { regionId, branchId, audience, merchantIds, byPhone } = body;
  const target = { audience, merchantIds: [...new Set(merchantIds)], byPhone };
  if (branchId !== null && regionId !== null) {
    throw invalidField("branchId", "اختر فرعاً أو إقليماً، وليس الاثنين");
  }
  if (branchId !== null) {
    const isHere = await tx.$count(
      branches,
      and(eq(branches.id, branchId), branchesInScope(actor)),
    );
    if (isHere === 0) throw notFound("الفرع");
    return { ...target, regionId: null, branchId };
  }
  if (actor.scope === "branch") return { ...target, regionId: null, branchId: actor.branchId };
  if (actor.scope === "region") {
    if (regionId !== null && regionId !== actor.regionId) throw notFound("الإقليم");
    return { ...target, regionId: actor.regionId, branchId: null };
  }
  if (regionId !== null && (await tx.$count(regions, eq(regions.id, regionId))) === 0) {
    throw notFound("الإقليم");
  }
  return { ...target, regionId, branchId: null };
}

/** الشرط نفسه عند العد وعند الإرسال */
export function chosen({ regionId, branchId, audience, merchantIds }: Target): SQL | undefined {
  const isBusy = sql`exists (select 1 from ${shipments} where ${shipments.merchantId} = ${merchants.id}
    and ${shipments.createdAt} > now() - interval '30 days')`;
  const byActivity = { all: undefined, busy: isBusy, quiet: sql`not ${isBusy}` }[audience];
  return and(
    ...[eq(merchants.isActive, true), isNull(merchants.mergedInto)],
    // شركة التوصيل حسابها حساب تاجر، ولا يعنيها ما نقوله للتجار
    sql`not exists (select 1 from ${carriers} where ${carriers.merchantId} = ${merchants.id})`,
    branchId === null ? undefined : eq(merchants.branchId, branchId),
    regionId === null ? undefined : sql`${merchants.branchId} in ${branchIdsOfRegion(regionId)}`,
    merchantIds.length > 0 ? inArray(merchants.id, merchantIds) : byActivity,
  );
}
/** من يدير الحساب ودخل تطبيقه. مدخل الطلبات والمجهّز لا يعنيهما إعلان الإدارة */
export const IS_READER = and(
  inArray(merchantMembers.job, ["owner", "store_manager"]),
  sql`${merchantMembers.joinedAt} is not null and ${merchantMembers.stoppedAt} is null`,
);
/** هاتف صاحب الحساب الذي يدخل به، أو هاتف عقده إذا لم يدخل بعد */
const OWNER_PHONE = sql<string>`coalesce(${merchantMembers.phone}, ${merchants.phone})`;
const IS_OWNER = and(
  ...[eq(merchantMembers.merchantId, merchants.id), eq(merchantMembers.job, "owner")],
  sql`${merchantMembers.joinedAt} is not null and ${merchantMembers.stoppedAt} is null`,
);

/** يُقرأ بصلاحية النظام: نشاط التاجر قد يكون في فرع لا يراه السائل، والمكان محدد من قبل */
export const reachOf = (tx: Tx, target: Target): Promise<AudienceCount> =>
  elevated(tx, async () => {
    const people = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(merchantMembers)
      .innerJoin(merchants, eq(merchants.id, merchantMembers.merchantId))
      .where(and(IS_READER, chosen(target)));
    const phones = target.byPhone ? await phonesOf(tx, target) : [];
    return {
      merchants: await tx.$count(merchants, chosen(target)),
      people: onlyRow(people).count,
      phones: phones.length,
    };
  });

/** من عنده حسابان بالهاتف نفسه تصله واحدة */
export const phonesOf = (tx: Tx, target: Target) =>
  tx
    .selectDistinctOn([OWNER_PHONE], {
      ...{ merchantId: merchants.id, branchId: merchants.branchId },
      phone: OWNER_PHONE.as("owner_phone"),
    })
    .from(merchants)
    .leftJoin(merchantMembers, IS_OWNER)
    .where(
      and(
        chosen(target),
        sql`not exists (select 1 from ${messageStops} where ${messageStops.phone} = ${OWNER_PHONE})`,
      ),
    )
    .orderBy(OWNER_PHONE, asc(merchants.id));
