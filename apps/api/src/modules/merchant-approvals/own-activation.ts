/** ما يراه صاحب الحساب من تفعيله في تطبيقه */
import type { OwnActivation } from "@dahab/shared";
import { desc, eq } from "drizzle-orm";
import { type Db, elevated } from "../../db/client.ts";
import { branches, merchantActivations, merchants } from "../../db/schema/index.ts";
import { forbidden } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";

/** null إذا كان حسابه مفتوحاً. من رُفض تفعيله خرج من حسابه، فلا يصل إلى هنا */
export function ownActivation(db: Db, member: Member): Promise<OwnActivation | null> {
  if (member.job !== "owner") throw forbidden("هذا لصاحب الحساب");
  return db.asMember(member, (tx) =>
    elevated(tx, async () => {
      if (!member.isHeld) return null;
      const [latest] = await tx
        .select({ row: merchantActivations, branch: branches })
        .from(merchantActivations)
        .innerJoin(merchants, eq(merchants.id, merchantActivations.merchantId))
        .innerJoin(branches, eq(branches.id, merchants.branchId))
        .where(eq(merchantActivations.merchantId, member.merchantId))
        .orderBy(desc(merchantActivations.id))
        .limit(1);
      if (!latest) return null;
      const { row, branch } = latest;
      return {
        linkedAt: row.setUpAt?.toISOString() ?? null,
        signedAt: row.sentAt?.toISOString() ?? null,
        callTail: row.contractPhone.slice(-2),
        branchName: branch.name,
        branchPhone: branch.phone,
      };
    }),
  );
}
