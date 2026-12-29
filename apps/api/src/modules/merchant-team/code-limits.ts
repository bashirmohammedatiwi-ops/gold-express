/** حدود الرموز على الرقم الواحد: كم يُطلب منها، وكم خطأ يُقبل، ومتى يفتحها له الدعم */
import { and, gt, inArray, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { CODE_PURPOSES, loginThrottle } from "../../db/schema/index.ts";
import { AppError } from "../../lib/errors.ts";
import { reserveAttempt, tooMany } from "../auth/throttle.ts";

export type CodePurpose = (typeof CODE_PURPOSES)[number];

/** في ربع ساعة. الرسالة تكلف مالاً، وكثرتها تزعج صاحب الرقم */
const MOST_PER_PHONE = 5;
const MOST_PER_ADDRESS = 30;
const DAY_MINUTES = 24 * 60;
/**
 * في اليوم للرقم الواحد. كل غرض وحده: من لا يعرف كلمة السر يستنفد رموز اختيارها فقط،
 * ويبقى صاحب الرقم يدخل ويدير حسابه.
 */
const MOST_PER_DAY: Record<CodePurpose, number> = {
  password: 10,
  device: 10,
  owner_action: 20,
  shipment_change: 20,
  amount_change: 20,
  new_phone: 10,
  carrier_password: 10,
  carrier_device: 10,
};
/** محاولات خاطئة في اليوم على الرقم، مهما تبدلت رموزه */
const MOST_WRONG_PER_DAY = 15;
/** كم مرة يفتحها الدعم للرقم في اليوم. بعدها السبب ليس نسياناً */
const MOST_OPENED_PER_DAY = 3;

const recentKey = (purpose: CodePurpose, phone: string) => `code:${purpose}:${phone}`;
const dayKey = (purpose: CodePurpose, phone: string) => `code:day:${purpose}:${phone}`;
export const wrongKey = (purpose: CodePurpose, phone: string) => `code:wrong:${purpose}:${phone}`;

const dayIsOver = () =>
  new AppError(429, "day_limit", "وصل هذا الرقم حد اليوم من الرموز. حاول غداً أو تواصل معنا");

export async function countCode(
  tx: Tx,
  phone: string,
  purpose: CodePurpose,
  ip: string,
): Promise<() => void> {
  const byPhone = await reserveAttempt(tx, recentKey(purpose, phone));
  const byAddress = await reserveAttempt(tx, `code:address:${ip}`);
  const today = await reserveAttempt(tx, dayKey(purpose, phone), DAY_MINUTES);
  // الرفض بعد أن تُحفظ الأعداد، فلا يمحوها
  return () => {
    if (byPhone > MOST_PER_PHONE || byAddress > MOST_PER_ADDRESS) throw tooMany();
    if (today > MOST_PER_DAY[purpose]) throw dayIsOver();
  };
}

export async function countTry(tx: Tx, phone: string, purpose: CodePurpose): Promise<() => void> {
  const wrong = await reserveAttempt(tx, wrongKey(purpose, phone), DAY_MINUTES);
  return () => {
    if (wrong > MOST_WRONG_PER_DAY) throw dayIsOver();
  };
}

/** أي هذه الأرقام توقفت عنه الرموز إلى الغد */
export async function blockedPhones(tx: Tx, phones: readonly string[]): Promise<Set<string>> {
  const limits = phones.flatMap((phone) =>
    CODE_PURPOSES.flatMap((purpose) => [
      { phone, key: dayKey(purpose, phone), most: MOST_PER_DAY[purpose] },
      { phone, key: wrongKey(purpose, phone), most: MOST_WRONG_PER_DAY },
    ]),
  );
  if (limits.length === 0) return new Set();
  const rows = await elevated(tx, () =>
    tx
      .select({ key: loginThrottle.key, count: loginThrottle.failures })
      .from(loginThrottle)
      .where(
        and(
          inArray(
            loginThrottle.key,
            limits.map(({ key }) => key),
          ),
          gt(loginThrottle.since, sql`now() - make_interval(mins => ${DAY_MINUTES})`),
        ),
      ),
  );
  const counts = new Map(rows.map(({ key, count }) => [key, count]));
  return new Set(
    limits.filter(({ key, most }) => (counts.get(key) ?? 0) >= most).map(({ phone }) => phone),
  );
}

/** يبدأ الرقم يومه من جديد */
export async function openCodes(tx: Tx, phone: string): Promise<void> {
  if ((await reserveAttempt(tx, `code:opened:${phone}`, DAY_MINUTES)) > MOST_OPENED_PER_DAY) {
    throw new AppError(429, "opened_often", "فُتحت رموز هذا الرقم ثلاث مرات اليوم. يكمل غداً");
  }
  const keys = CODE_PURPOSES.flatMap((purpose) => [
    recentKey(purpose, phone),
    dayKey(purpose, phone),
    wrongKey(purpose, phone),
  ]);
  await elevated(tx, () => tx.delete(loginThrottle).where(inArray(loginThrottle.key, keys)));
}
