/** ما نستطيعه نحن في فريق التاجر: نراه، ونوقف موظفاً فيه إذا طلب صاحب الحساب على رقمه المثبت */
import type { TeamMember } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { merchantMembers, merchants } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, notFound } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { merchantsInScope } from "../../lib/scope.ts";
import { endMemberSessions } from "./member-sessions.ts";
import { readTeam, toTeamMember } from "./team-view.ts";

async function merchantAt(tx: Tx, actor: Actor, id: number) {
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
): Promise<{ merchantName: string; members: TeamMember[] }> =>
  db.asActor(actor, async (tx) => {
    const { name } = await merchantAt(tx, actor, merchantId);
    const team = await readTeam(tx, merchantId);
    return { merchantName: name, members: team.map((found) => toTeamMember(null, found)) };
  });

export const stopForOwner = (
  db: Db,
  events: Pick<Events, "member">,
  actor: Actor,
  { id: merchantId, memberId, note }: { id: number; memberId: number; note: string },
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const { branchId } = await merchantAt(tx, actor, merchantId);
    const [member] = await tx
      .select()
      .from(merchantMembers)
      .where(and(eq(merchantMembers.id, memberId), eq(merchantMembers.merchantId, merchantId)));
    if (!member) throw notFound("الموظف");
    if (member.job === "owner") throw forbidden("حساب صاحب التاجر لا يُوقف من هنا");
    if (member.stoppedAt) return;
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
