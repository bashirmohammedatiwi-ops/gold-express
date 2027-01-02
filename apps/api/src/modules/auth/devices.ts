/** أجهزة أكمل أصحابها الدخول منها. رمز الجهاز في متصفحه، وفي القاعدة بصمته فقط */
import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { deviceRequests, knownDevices } from "../../db/schema/index.ts";
import { newToken, sha256 } from "../../lib/crypto.ts";
import { AppError } from "../../lib/errors.ts";

/** يعرف الجهاز سنة كاملة بعد آخر دخول منه */
export const DEVICE_DAYS = 365;

/** هاتف يتناوب عليه أكثر من واحد يحفظ رمزاً لكل منهم، آخرهم أولاً */
const MOST_ON_ONE_PHONE = 5;
export const tokensOf = (cookie: string | undefined, most = MOST_ON_ONE_PHONE): string[] =>
  cookie ? cookie.split(".").slice(0, most) : [];
export const withToken = (
  cookie: string | undefined,
  token: string,
  most = MOST_ON_ONE_PHONE,
): string => [token, ...tokensOf(cookie, most)].slice(0, most).join(".");

export async function findDevice(tx: Tx, userId: string, tokens: string[]): Promise<string | null> {
  const [row] = await tx
    .update(knownDevices)
    .set({ lastUsedAt: new Date() })
    .where(
      and(eq(knownDevices.userId, userId), inArray(knownDevices.tokenHash, tokens.map(sha256))),
    )
    .returning({ id: knownDevices.id });
  return row?.id ?? null;
}

export async function rememberDevice(tx: Tx, userId: string): Promise<string> {
  const token = newToken();
  await tx.insert(knownDevices).values({ userId, tokenHash: sha256(token) });
  return token;
}

/** من يعرف كلمته ويجرب من هواتف كثيرة لا يملأ شاشة مديره */
const MOST_WAITING = 5;

/**
 * الهاتف الذي طلب من قبل يبقى على جوابه، ولو كان رفضاً، حتى تتبدل كلمة صاحبه.
 * device رمزه ليُحفظ فيه، وهو null إذا كان فيه من قبل.
 */
export async function askForDevice(
  tx: Tx,
  userId: string,
  tokens: string[],
  userAgent: string | null,
): Promise<{ requestId: string; device: string | null }> {
  const [before] = await tx
    .select({ id: deviceRequests.id })
    .from(deviceRequests)
    .where(
      and(eq(deviceRequests.userId, userId), inArray(deviceRequests.tokenHash, tokens.map(sha256))),
    );
  if (before) return { requestId: before.id, device: null };
  const waiting = and(
    eq(deviceRequests.userId, userId),
    isNull(deviceRequests.decidedAt),
    isNotNull(deviceRequests.tokenHash),
  );
  if ((await tx.$count(deviceRequests, waiting)) >= MOST_WAITING) {
    throw new AppError(409, "too_many_devices", "هواتف كثيرة تنتظر الموافقة. راجع مدير فرعك");
  }
  const device = newToken();
  const asked = await tx
    .insert(deviceRequests)
    .values({ userId, tokenHash: sha256(device), userAgent })
    .returning({ id: deviceRequests.id });
  return { requestId: onlyRow(asked).id, device };
}

/** تبدلت كلمته: كل هاتف يدخل من جديد */
export async function forgetDevicesOf(tx: Tx, userId: string): Promise<void> {
  await tx.delete(knownDevices).where(eq(knownDevices.userId, userId));
  await tx.update(deviceRequests).set({ tokenHash: null }).where(eq(deviceRequests.userId, userId));
}
