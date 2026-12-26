/** ما نستطيعه نحن في فريق التاجر: نراه، ونوقف موظفاً فيه أو نفتح رموز رقمه بعد أن نتأكد من صاحبه */
import type { MerchantMember } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { merchantMembers, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, notFound } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { merchantsInScope } from "../../lib/scope.ts";
import { blockedPhones, openCodes } from "./code-limits.ts";
import { endMemberSessions } from "./member-sessions.ts";
import { readTeam, toTeamMember } from "./team-view.ts";

export async function merchantAt(tx: Tx, actor: Actor, id: number) {
  const [merchant] = await tx
    .select({ name: merchants.name, branchId: merchants.branchId })
    .from(merchants)
    .where(and(eq(merchants.id, id), merchantsInScope(actor)));
  if (!merchant) throw notFound("التاجر");
  return merchant;
}

export const teamOfMerchant = (
  db: Db,
  actor: Actor,
  merchantId: number,
): Promise<{ merchantName: string; members: MerchantMember[] }> =>
  db.asActor(actor, async (tx) => {
    const { name } = await merchantAt(tx, actor, merchantId);
    const team = await readTeam(tx, merchantId);
    const members = team.map((found) => toTeamMember(null, found));
    const blocked = await blockedPhones(
      tx,
      members.map(({ phone }) => phone),
    );
    return {
      merchantName: name,
      members: members.map((one) => ({ ...one, codesBlocked: blocked.has(one.phone) })),
    };
  });

interface Asked {
  id: number;
  memberId: number;
  note: string;
}

async function memberAt(tx: Tx, merchantId: number, memberId: number) {
  const found = (await readTeam(tx, merchantId)).map((row) => toTeamMember(null, row));
  const member = found.find(({ id }) => id === memberId);
  if (!member) throw notFound("الموظف");
  return member;
}

/** وصل رقمه حد الرموز وهو يحتاج الدخول. لا يرى الموظف رمزاً: يطلبه صاحب الرقم من جديد */
export const openCodesFor = (
  db: Db,
  actor: Actor,
  { id: merchantId, memberId, note }: Asked,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const { branchId } = await merchantAt(tx, actor, merchantId);
    const { phone, fullName } = await memberAt(tx, merchantId, memberId);
    await openCodes(tx, phone);
    await writeAudit(tx, meta, {
      ...{ actor, merchantId, branchId, action: "team.codes_opened" },
      entity: { id: memberId, label: fullName },
      after: { reason: note },
    });
  });

export const stopForOwner = (
  db: Db,
  events: Pick<Events, "member">,
  actor: Actor,
  { id: merchantId, memberId, note }: Asked,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const { branchId } = await merchantAt(tx, actor, merchantId);
    const member = await memberAt(tx, merchantId, memberId);
    if (member.job === "owner") throw forbidden("حساب صاحب التاجر لا يُوقف من هنا");
    if (member.state === "stopped") return;
    await elevated(tx, () =>
      tx
        .update(merchantMembers)
        .set({ stoppedAt: new Date(), stopReason: "support" })
        .where(eq(merchantMembers.id, memberId)),
    );
    await endMemberSessions(tx, memberId);
    await writeAudit(tx, meta, {
      actor,
      merchantId,
      branchId,
      action: "team.stopped",
      entity: { id: memberId, label: member.fullName },
      after: { reason: `بطلب صاحب الحساب: ${note}` },
    });
    await events.member(tx, memberId);
  });
