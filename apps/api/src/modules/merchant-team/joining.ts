/** الشخص يبدأ عمله عند التاجر: صاحب الحساب حين يثبت أنه هو، والموظف حين يقبل دعوته */
import { and, eq, type SQL } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantMembers } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { IS_INVITED } from "./places.ts";

/** صاحب الحساب سجلناه نحن برقمه، فإثبات الرقم يكفي. الموظف يقبل دعوته بنفسه */
export const claimAccounts = (tx: Tx, person: { id: string; phone: string }, meta: RequestMeta) =>
  join(
    tx,
    and(eq(merchantMembers.phone, person.phone), eq(merchantMembers.job, "owner"), IS_INVITED),
    person.id,
    meta,
  );

export async function join(
  tx: Tx,
  where: SQL | undefined,
  personId: string,
  meta: RequestMeta,
): Promise<number> {
  const joined = await tx
    .update(merchantMembers)
    .set({ personId, joinedAt: new Date(), inviteEndsAt: null })
    .where(where)
    .returning();
  for (const member of joined) {
    await writeAudit(tx, meta, {
      actor: null,
      member,
      merchantId: member.merchantId,
      action: "team.joined",
      entity: { id: member.id, label: member.fullName },
    });
  }
  return joined.length;
}
