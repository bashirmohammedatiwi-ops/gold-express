/** أجهزة أكمل أصحابها الدخول منها. رمز الجهاز في متصفحه، وفي القاعدة بصمته فقط */
import { and, eq } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { knownDevices } from "../../db/schema/index.ts";
import { newToken, sha256 } from "../../lib/crypto.ts";

/** يعرف الجهاز سنة كاملة بعد آخر دخول منه */
export const DEVICE_DAYS = 365;

export async function findDevice(tx: Tx, userId: string, token: string): Promise<string | null> {
  const [row] = await tx
    .update(knownDevices)
    .set({ lastUsedAt: new Date() })
    .where(and(eq(knownDevices.userId, userId), eq(knownDevices.tokenHash, sha256(token))))
    .returning({ id: knownDevices.id });
  return row?.id ?? null;
}

export async function rememberDevice(tx: Tx, userId: string): Promise<string> {
  const token = newToken();
  await tx.insert(knownDevices).values({ userId, tokenHash: sha256(token) });
  return token;
}
