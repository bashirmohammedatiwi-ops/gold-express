/**
 * المكان الوحيد الذي يقرأ أسرار الدخول أو يكتبها.
 * القاعدة لا تسمح بجدول user_secrets لأي مستخدم، فالوصول إليه يحتاج صلاحية النظام.
 */
import { and, eq, isNull, ne } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { knownDevices, recoveryCodes, sessions, userSecrets } from "../../db/schema/index.ts";

type Secrets = typeof userSecrets.$inferSelect;

export const readSecrets = (tx: Tx, userId: string): Promise<Secrets | undefined> =>
  elevated(tx, async () => {
    const [row] = await tx
      .select()
      .from(userSecrets)
      .where(eq(userSecrets.userId, userId))
      .for("update");
    return row;
  });

export const createSecrets = (tx: Tx, values: typeof userSecrets.$inferInsert) =>
  elevated(tx, () => tx.insert(userSecrets).values(values));

export const updateSecrets = (
  tx: Tx,
  userId: string,
  values: Partial<Omit<typeof userSecrets.$inferInsert, "userId">>,
) => elevated(tx, () => tx.update(userSecrets).set(values).where(eq(userSecrets.userId, userId)));

export const deleteRecoveryCodes = (tx: Tx, userId: string) =>
  elevated(tx, () => tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, userId)));

/**
 * يُخرج المستخدم من أجهزته، إلا الجلسة except إذا كانت له.
 * forget ينسى الأجهزة أيضاً، لما نشك بمن يستعملها.
 */
export const endSessions = (
  tx: Tx,
  userId: string,
  { forget = false, except }: { forget?: boolean; except?: string } = {},
) =>
  elevated(tx, async () => {
    await tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
          except ? ne(sessions.id, except) : undefined,
        ),
      );
    if (forget) await tx.delete(knownDevices).where(eq(knownDevices.userId, userId));
  });
