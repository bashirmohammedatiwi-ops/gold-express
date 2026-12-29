/** الفريق كما يراه التاجر ومن يعمل معه عندنا */
import {
  GOVERNORATES,
  type Governorate,
  type Membership,
  mayManage,
  memberCan,
  type TeamMember,
  workSentences,
} from "@dahab/shared";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantMembers } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { type MemberRow, storesOfMembers } from "./places.ts";

export interface TeamRow {
  row: MemberRow & { phone: string };
  stores: { id: number; name: string }[];
}

/** الأشخاص وحدهم. مفاتيح الربط لها صفحتها */
export async function readTeam(tx: Tx, merchantId: number): Promise<TeamRow[]> {
  const rows = await tx
    .select()
    .from(merchantMembers)
    .where(and(eq(merchantMembers.merchantId, merchantId), isNotNull(merchantMembers.phone)))
    .orderBy(asc(merchantMembers.id));
  const stores = await storesOfMembers(
    tx,
    rows.map(({ id }) => id),
  );
  return rows.map((row) => ({
    row: { ...row, phone: row.phone ?? "" },
    stores: stores.get(row.id) ?? [],
  }));
}

export const membershipOf = ({ row, stores }: TeamRow): Membership => ({
  job: row.job,
  powers: row.powers,
  allStores: row.allStores,
  storeIds: stores.map(({ id }) => id),
  onlyOwn: row.onlyOwn,
  governorates: row.governorates,
});

export const governoratesText = (codes: readonly Governorate[]): string =>
  codes.length === 0 ? "كل المحافظات" : codes.map((code) => GOVERNORATES[code]).join("، ");

function stateOf({ stoppedAt, joinedAt, inviteEndsAt, job }: MemberRow): TeamMember["state"] {
  if (stoppedAt) return "stopped";
  if (joinedAt) return "active";
  return job === "owner" || (inviteEndsAt && inviteEndsAt > new Date())
    ? "invited"
    : "invite_ended";
}

/** reader غائب لمن يقرأ من عندنا: يطّلع ولا يدير */
export const toTeamMember = (reader: Member | null, found: TeamRow): TeamMember => ({
  id: found.row.id,
  fullName: found.row.fullName,
  phone: found.row.phone,
  job: found.row.job,
  powers: found.row.powers,
  allStores: found.row.allStores,
  stores: found.stores,
  onlyOwn: found.row.onlyOwn,
  governorates: found.row.governorates,
  discountPerShipment: found.row.discountPerShipment,
  discountPerDay: found.row.discountPerDay,
  state: stateOf(found.row),
  stopReason: found.row.stopReason,
  lastSeenAt: found.row.lastSeenAt?.toISOString() ?? null,
  ...workSentences(found.row),
  canManage:
    reader !== null && found.row.id !== reader.id && mayManage(reader, membershipOf(found)),
});

/** مدير المتجر يرى من يعمل في متاجره. الباقون شأن صاحب الحساب. وتاجر بلا متاجر كله مكان واحد */
export const isShownTo = (reader: Member, { row, stores }: TeamRow): boolean =>
  memberCan(reader, "account.own") ||
  row.id === reader.id ||
  stores.some(({ id }) => reader.allStores || reader.storeIds.includes(id)) ||
  (!reader.allStores && !row.allStores && reader.storeIds.length + stores.length === 0);
