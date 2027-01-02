/** ما فعله الشخص بحسابه كله. يُكتب عند كل تاجر يعمل عنده، فيراه صاحب ذلك التاجر وموظفونا */
import type { AuditAction } from "@dahab/shared";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantMembers } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";

export async function logOf(
  tx: Tx,
  personId: string,
  action: AuditAction,
  meta: RequestMeta,
): Promise<void> {
  const members = await tx
    .select()
    .from(merchantMembers)
    .where(
      and(
        eq(merchantMembers.personId, personId),
        isNotNull(merchantMembers.joinedAt),
        isNull(merchantMembers.stoppedAt),
      ),
    );
  for (const member of members) {
    await writeAudit(tx, meta, {
      ...{ actor: null, member, merchantId: member.merchantId, action },
      entity: { id: member.id, label: member.fullName },
    });
  }
}
