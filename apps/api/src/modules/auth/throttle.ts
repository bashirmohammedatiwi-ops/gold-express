/**
 * حدود المحاولات. القاعدة: من يخمّن يُبطَّأ، ولا يستطيع أن يقفل الحساب على صاحبه.
 * - خمس محاولات لكل رقم من كل عنوان، ثم انتظار 15 دقيقة لذلك العنوان وحده.
 * - مجموع محاولات الرقم من كل العناوين يُبطَّأ تدريجياً، وأقصاه محاولة كل دقيقة.
 * - جهاز سبق أن أكمل صاحبه الدخول منه له عدّاد مستقل، فلا يؤثر عليه تخمين غيره.
 */
import { and, eq, like, not, or, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { loginThrottle } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";

export const MAX_FAILURES = 5;
const WINDOW_MINUTES = 15;
const FREE_ATTEMPTS = 20;
const MAX_DELAY_SECONDS = 60;

export const tooMany = () =>
  new AppError(429, "locked", `محاولات كثيرة. انتظر ${WINDOW_MINUTES} دقيقة ثم حاول مرة ثانية`);
const slowDown = () =>
  new AppError(429, "slow_down", "محاولات كثيرة على هذا الرقم. انتظر دقيقة ثم حاول مرة ثانية");

const endedAfter = (minutes: number) =>
  sql`${loginThrottle.since} < now() - make_interval(mins => ${minutes})`;
const expired = endedAfter(WINDOW_MINUTES);

/**
 * يحجز محاولة قبل فحصها، فلا تنفع المحاولات المتوازية في تجاوز الحد.
 * يرجع عدد المحاولات الفاشلة ضمن المدة الحالية.
 */
export const reserveAttempt = (
  tx: Tx,
  key: string,
  windowMinutes = WINDOW_MINUTES,
): Promise<number> =>
  elevated(tx, async () => {
    const expired = endedAfter(windowMinutes);
    const row = onlyRow(
      await tx
        .insert(loginThrottle)
        .values({ key, failures: 1 })
        .onConflictDoUpdate({
          target: loginThrottle.key,
          set: {
            failures: sql`case when ${expired} then 1 else ${loginThrottle.failures} + 1 end`,
            since: sql`case when ${expired} then now() else ${loginThrottle.since} end`,
            lastAt: sql`now()`,
          },
        })
        .returning({ failures: loginThrottle.failures }),
    );
    return row.failures;
  });

/** كم محاولة ضمن المدة، بلا أن تُحسب هذه */
export async function attemptsOf(tx: Tx, key: string, windowMinutes: number): Promise<number> {
  const [row] = await elevated(tx, () =>
    tx
      .select({ failures: loginThrottle.failures })
      .from(loginThrottle)
      .where(and(eq(loginThrottle.key, key), not(endedAfter(windowMinutes)))),
  );
  return row?.failures ?? 0;
}

/** المحاولة المرفوضة لا تُحسب، فلا يمدد المهاجم الانتظار بتكرارها */
export async function reserveAcrossAddresses(tx: Tx, key: string): Promise<void> {
  const [row] = await tx
    .select({
      failures: loginThrottle.failures,
      expired: sql<boolean>`${expired}`,
      idleSeconds: sql<number>`extract(epoch from now() - ${loginThrottle.lastAt})::float`,
    })
    .from(loginThrottle)
    .where(eq(loginThrottle.key, key))
    .for("update");
  if (row && !row.expired && row.failures >= FREE_ATTEMPTS) {
    const delay = Math.min(MAX_DELAY_SECONDS, 2 ** (row.failures - FREE_ATTEMPTS));
    if (row.idleSeconds < delay) throw slowDown();
  }
  await reserveAttempt(tx, key);
}

/** نجاح الدخول يلغي محاولته هو فقط، ولا يعيد للمهاجم محاولاته */
export const forgiveAttempt = (tx: Tx, key: string) =>
  tx
    .update(loginThrottle)
    .set({ failures: sql`greatest(${loginThrottle.failures} - 1, 0)` })
    .where(eq(loginThrottle.key, key));

export const clearAttempts = (tx: Tx, key: string) =>
  elevated(tx, () => tx.delete(loginThrottle).where(eq(loginThrottle.key, key)));

export const loginKeys = (phone: string, ip: string) => ({
  address: `login:${phone}:${ip}`,
  phone: `login:${phone}`,
});
export const mfaKey = (userId: string) => `mfa:${userId}`;

/** بعد إصدار كلمة مؤقتة يبدأ الموظف بلا محاولات سابقة */
export const clearLoginAttempts = (tx: Tx, phone: string) =>
  elevated(tx, () =>
    tx
      .delete(loginThrottle)
      .where(
        or(eq(loginThrottle.key, `login:${phone}`), like(loginThrottle.key, `login:${phone}:%`)),
      ),
  );
export const clearMfaAttempts = (tx: Tx, userId: string) => clearAttempts(tx, mfaKey(userId));
