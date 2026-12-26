/**
 * ورقة يحملها هاتف موظف التاجر مع كل شحنة يكتبها بلا إنترنت: تقول من كتبها ومتى كان آخر اتصال له.
 * إذا خرج من عمله قبل أن تصل فلا جلسة له، وقد يكون زميله هو الداخل الآن من الهاتف نفسه.
 * لا تفتح شيئاً: ما يصل بها ينتظر قرار صاحب الحساب.
 */
import { timingSafeEqual } from "node:crypto";
import { fingerprint } from "../../lib/crypto.ts";
import { AppError } from "../../lib/errors.ts";

/** بعدها طلب الزبون لم يعد طلباً، ولا يبقى باب مفتوح لمن خرج من عمله */
export const LATE_DAYS = 30;

const today = () => Math.floor(Date.now() / 86_400_000);
const sign = (memberId: number, day: number, key: Buffer) =>
  fingerprint(`late:${memberId}:${day}`, key);

export const newWriterPass = (memberId: number, key: Buffer): string =>
  `${memberId}.${today()}.${sign(memberId, today(), key)}`;

/** null إذا لم نكتبها نحن */
export function writerFrom(pass: string, keys: readonly Buffer[]): number | null {
  const [, id, day, mark = ""] = /^(\d{1,9})\.(\d{1,6})\.([\w-]{43})$/.exec(pass) ?? [];
  const [memberId, written] = [Number(id), Number(day)];
  const isOurs = keys.some((key) => {
    const right = Buffer.from(sign(memberId, written, key));
    return right.length === mark.length && timingSafeEqual(right, Buffer.from(mark));
  });
  if (!isOurs) return null;
  if (today() - written > LATE_DAYS) {
    throw new AppError(409, "too_late", "مر على هذه الشحنة أكثر من شهر");
  }
  return memberId;
}
