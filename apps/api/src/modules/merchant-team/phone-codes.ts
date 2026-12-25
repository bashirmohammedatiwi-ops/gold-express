/** رموز على الهاتف: إصدارها، وفحصها، ومن أين لا يُطلب المزيد منها */
import { randomInt } from "node:crypto";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { phoneCodes } from "../../db/schema/index.ts";
import { fingerprint } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import type { Messages } from "../../lib/messages.ts";
import { reserveAttempt, tooMany } from "../auth/throttle.ts";

export type CodePurpose = (typeof phoneCodes.$inferSelect)["purpose"];

const LIFE_MINUTES = 10;
const MOST_TRIES = 5;
/** في ربع ساعة. الرسالة تكلف مالاً، وكثرتها تزعج صاحب الرقم */
const MOST_PER_PHONE = 5;
const MOST_PER_ADDRESS = 30;

const TEXTS: Record<CodePurpose, string> = {
  password: "رمز اختيار كلمة السر",
  device: "رمز الدخول من جهاز جديد",
  owner_action: "رمز تأكيد تغيير في حسابك",
};

export class PhoneCodes {
  readonly #db: Db;
  readonly #messages: Messages;
  readonly #key: Buffer;

  constructor(db: Db, messages: Messages, key: Buffer) {
    this.#db = db;
    this.#messages = messages;
    this.#key = key;
  }

  /** يُحسب على الرقم وعلى العنوان، ولو لم يكن للرقم حساب، فلا يعرف السائل الفرق */
  async reserve(phone: string, ip: string): Promise<void> {
    const [byPhone, byAddress] = await this.#db.asSystem(async (tx) => [
      await reserveAttempt(tx, `code:${phone}`),
      await reserveAttempt(tx, `code:address:${ip}`),
    ]);
    if ((byPhone ?? 0) > MOST_PER_PHONE || (byAddress ?? 0) > MOST_PER_ADDRESS) throw tooMany();
  }

  async send(phone: string, purpose: CodePurpose): Promise<void> {
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    const values = {
      codeHash: this.#hash(phone, code),
      tries: 0,
      expiresAt: new Date(Date.now() + LIFE_MINUTES * 60_000),
    };
    await this.#db.asSystem((tx) =>
      tx
        .insert(phoneCodes)
        .values({ phone, purpose, ...values })
        .onConflictDoUpdate({ target: [phoneCodes.phone, phoneCodes.purpose], set: values }),
    );
    await this.#messages.send(
      phone,
      `ذهب اكسبرس: ${TEXTS[purpose]} ${code}. صالح ${LIFE_MINUTES} دقائق. لا تعطه لأحد، ولن نطلبه منك.`,
    );
  }

  /** يُحسب قبل فحصه وفي معاملة وحده، فلا تنفع المحاولات المتوازية ولا يمحوها رفض الطلب */
  async assertRight(phone: string, purpose: CodePurpose, code: string): Promise<void> {
    const [row] = await this.#db.asSystem((tx) =>
      tx
        .update(phoneCodes)
        .set({ tries: sql`${phoneCodes.tries} + 1` })
        .where(and(isFor(phone, purpose), lt(phoneCodes.tries, MOST_TRIES)))
        .returning(),
    );
    if (row?.codeHash !== this.#hash(phone, code)) {
      throw invalidField("code", "الرمز غير صحيح أو انتهى وقته. اطلب رمزاً جديداً");
    }
  }

  /** مع الفعل نفسه في معاملته: إذا رُفض الفعل بقي الرمز، وإذا تم لا يُستعمل ثانية */
  async spend(tx: Tx, phone: string, purpose: CodePurpose, code: string): Promise<void> {
    const spent = await elevated(tx, () =>
      tx
        .delete(phoneCodes)
        .where(and(isFor(phone, purpose), eq(phoneCodes.codeHash, this.#hash(phone, code))))
        .returning({ phone: phoneCodes.phone }),
    );
    if (spent.length === 0) throw new AppError(409, "code_used", "استُعمل هذا الرمز. اطلب غيره");
  }

  /** ستة أرقام تُخمَّن من بصمتها، فتدخل فيها قيمة سرية لا توجد في القاعدة */
  #hash(phone: string, code: string): string {
    return fingerprint(`${phone}:${code}`, this.#key);
  }
}

const isFor = (phone: string, purpose: CodePurpose) =>
  and(
    eq(phoneCodes.phone, phone),
    eq(phoneCodes.purpose, purpose),
    gt(phoneCodes.expiresAt, sql`now()`),
  );
