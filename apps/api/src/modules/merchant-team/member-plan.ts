/** عمل الموظف قبل أن يُحفظ: صلاحياته وحدوده ومتاجره، وهل يملك من يعطيها أن يعطيها */
import {
  coversAccount,
  DISCOUNT_PER_DAY,
  DISCOUNT_PER_SHIPMENT,
  type Governorate,
  GUARDED_POWERS,
  JOBS,
  type Membership,
  MOST_MEMBERS,
  mayManage,
  memberCan,
  type OptionalPower,
  type teamChangeBody,
} from "@dahab/shared";
import { and, eq, isNotNull, isNull, ne } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { merchantMemberStores, merchantMembers } from "../../db/schema/index.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { storesSeenBy } from "./member-sessions.ts";
import type { TeamRow } from "./team-view.ts";

type Work = Omit<z.output<typeof teamChangeBody>, "fullName" | "code">;
export type Planned = Membership & {
  powers: OptionalPower[];
  governorates: Governorate[];
  discountPerShipment: number;
  discountPerDay: number;
};

/** العمل المطلوب كما سيُحفظ، بعد التأكد أن هذا الشخص يستطيع أن يعطيه */
export async function planFor(
  tx: Tx,
  member: Member,
  { job, powers, storeIds, onlyOwn, governorates, ...limits }: Work,
  before: TeamRow | null,
): Promise<Planned> {
  const isSameJob = before?.row.job === job;
  // تبديل العمل يعيد الصلاحيات والحدين إلى أصل العمل الجديد
  const kept = isSameJob ? before.row : null;
  const plan = {
    job,
    powers: [...new Set(powers ?? kept?.powers ?? JOBS[job].optional)],
    onlyOwn,
    governorates: [...new Set(governorates ?? before?.row.governorates)],
    discountPerShipment:
      limits.discountPerShipment ?? kept?.discountPerShipment ?? DISCOUNT_PER_SHIPMENT,
    discountPerDay: limits.discountPerDay ?? kept?.discountPerDay ?? DISCOUNT_PER_DAY,
  };
  const allStores = coversAccount(plan);
  const planned: Planned = {
    ...plan,
    allStores,
    storeIds: allStores ? [] : [...new Set(storeIds)],
  };
  const isOwner = memberCan(member, "account.own");
  const isRaised =
    plan.discountPerShipment !== (kept?.discountPerShipment ?? DISCOUNT_PER_SHIPMENT) ||
    plan.discountPerDay !== (kept?.discountPerDay ?? DISCOUNT_PER_DAY);
  if (!mayManage(member, planned) || (!isOwner && isRaised)) {
    throw forbidden("هذا العمل أو هذه المتاجر يعطيها صاحب الحساب");
  }
  if (job === "accountant" && !plan.powers.includes("money.use")) {
    throw invalidField("powers", "عمل المحاسب هو صلاحية المال نفسها");
  }
  if (plan.governorates.length > 0 && plan.powers.some((power) => GUARDED_POWERS.includes(power))) {
    throw invalidField("governorates", "من يعمل في محافظات بعينها لا يأخذ المال ولا إدارة الفريق");
  }
  if (!allStores) await assertStores(tx, member, planned.storeIds);
  return planned;
}

/** تاجر بلا متاجر يعمل موظفوه على شحنات الحساب التي لا متجر لها */
async function assertStores(tx: Tx, member: Member, storeIds: readonly number[]): Promise<void> {
  const known = await storesSeenBy(tx, member);
  if (known.length > 0 && storeIds.length === 0) throw invalidField("storeIds", "اختر متجراً");
  if (!storeIds.every((id) => known.some((store) => store.id === id))) {
    throw invalidField("storeIds", "المتجر غير موجود");
  }
}

export async function assertRoom(tx: Tx, merchantId: number): Promise<void> {
  const count = await tx.$count(
    merchantMembers,
    and(
      eq(merchantMembers.merchantId, merchantId),
      ne(merchantMembers.job, "owner"),
      isNotNull(merchantMembers.phone),
      isNull(merchantMembers.stoppedAt),
    ),
  );
  if (count >= MOST_MEMBERS) {
    throw new AppError(
      409,
      "team_full",
      `وصل الفريق إلى ${MOST_MEMBERS} موظفاً. تواصل معنا لزيادته`,
    );
  }
}

export async function putStores(
  tx: Tx,
  merchantId: number,
  memberId: number,
  storeIds: readonly number[],
): Promise<void> {
  if (storeIds.length === 0) return;
  await tx
    .insert(merchantMemberStores)
    .values(storeIds.map((storeId) => ({ merchantId, memberId, storeId })));
}
