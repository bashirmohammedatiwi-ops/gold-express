/** رموز على الهاتف: إصدارها، وفحصها، ومن أين لا يُطلب المزيد منها */
import { randomInt } from "node:crypto";
import type { CodeSource } from "@dahab/shared";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Config } from "../../config.ts";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { phoneCodes } from "../../db/schema/index.ts";
import type { App } from "../../http/module.ts";
import { fingerprint } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { codesByMessage, createMessages, type Messages } from "../../lib/messages.ts";
import { Signs } from "../../lib/signs.ts";
import { forgiveAttempt } from "../auth/throttle.ts";
import { AppCodes } from "./app-codes.ts";
import { type CodePurpose, countCode, countTry, wrongKey } from "./code-limits.ts";
import { codeIn } from "./code-rules.ts";
import { PasswordCodes } from "./password-codes.ts";

const LIFE_MINUTES = 10;
const MOST_TRIES = 5;
const TEXTS: Record<CodePurpose, string> = {
  password: "رمز اختيار كلمة السر",
  device: "رمز الدخول من جهاز جديد",
  owner_action: "رمز تأكيد تغيير في حسابك",
  shipment_change: "رمز تغيير عنوان أو هاتف زبون الشحنة",
  amount_change: "رمز موافقتك على مبلغ الشحنة",
  new_phone: "رمز نقل حساب في تطبيق التاجر إلى رقمك هذا. الحساب",
  carrier_password: "رمز اختيار كلمة السر لبوابة شركات التوصيل",
  carrier_device: "رمز الدخول إلى بوابة شركات التوصيل من جهاز جديد",
};
/** رمز العنوان قد يطلبه موظف التاجر، ورمز المبلغ يقرؤه صاحب الحساب لموظف المتابعة */
const CARE = "لا تعطه لأحد، ولن نطلبه منك";
const CARE_FOR: Partial<Record<CodePurpose, string>> = {
  shipment_change: "أعطه لموظفك فقط إذا كنت تعرف هذا التغيير. نحن لا نطلبه منك",
  new_phone: "إذا لم تطلب هذا فلا تعطه لأحد",
  amount_change: "إذا وافقت اقرأه لموظف المتابعة الذي يكلمك، ولا تعطه لغيره",
};

/** رمز صاحب الحساب، من أين أتى. about ما يخصه الرمز، كرقم الشحنة */
export interface PhoneCodes {
  readonly from: CodeSource;
  /** يُحسب على الرقم وعلى العنوان، ولو لم يكن للرقم حساب، فلا يعرف السائل الفرق */
  reserve(phone: string, purpose: CodePurpose, ip: string): Promise<void>;
  /** يُكتب about في الرسالة، ولا يصلح الرمز لغيره */
  send(phone: string, purpose: CodePurpose, about?: string): Promise<void>;
  sendIfKnown(phone: string, purpose: CodePurpose, isKnown: boolean): Promise<void>;
  assertRight(phone: string, purpose: CodePurpose, code: string, about?: string): Promise<void>;
  /** مع الفعل نفسه في معاملته: إذا رُفض الفعل بقي الرمز، وإذا تم لا يُستعمل ثانية */
  spend(tx: Tx, phone: string, purpose: CodePurpose, code: string, about?: string): Promise<void>;
}

export class MessageCodes implements PhoneCodes {
  readonly from = "message";
  readonly #db: Db;
  readonly #messages: Messages;
  readonly #key: Buffer;
  readonly #onError: (error: unknown) => void;

  constructor(db: Db, messages: Messages, key: Buffer, onError: (error: unknown) => void) {
    this.#db = db;
    this.#messages = messages;
    this.#key = key;
    this.#onError = onError;
  }

  async reserve(phone: string, purpose: CodePurpose, ip: string): Promise<void> {
    this.#messages.assertOn();
    const assertAllowed = await this.#db.asSystem((tx) => countCode(tx, phone, purpose, ip));
    assertAllowed();
  }

  async send(phone: string, purpose: CodePurpose, about = ""): Promise<void> {
    await this.#deliver(phone, purpose, await this.#issue(phone, purpose, about), about);
  }

  /**
   * لمن لا نعرف بعد أنه صاحب الرقم: العمل نفسه والوقت نفسه، سواء كان للرقم حساب أم لا.
   * الإرسال بعد الجواب، وفشله يُسجل عندنا ولا يظهر له.
   */
  async sendIfKnown(phone: string, purpose: CodePurpose, isKnown: boolean): Promise<void> {
    const code = await this.#issue(phone, purpose);
    if (isKnown) this.#deliver(phone, purpose, code).catch(this.#onError);
  }

  async #issue(phone: string, purpose: CodePurpose, about = ""): Promise<string> {
    const code = String(randomInt(1_000_000)).padStart(6, "0");
    const values = {
      codeHash: this.#hash(phone, code, about),
      tries: 0,
      expiresAt: new Date(Date.now() + LIFE_MINUTES * 60_000),
    };
    await this.#db.asSystem((tx) =>
      tx
        .insert(phoneCodes)
        .values({ phone, purpose, ...values })
        .onConflictDoUpdate({ target: [phoneCodes.phone, phoneCodes.purpose], set: values }),
    );
    return code;
  }

  #deliver(phone: string, purpose: CodePurpose, code: string, about = ""): Promise<void> {
    const what = [TEXTS[purpose], about].filter(Boolean).join(" ");
    const care = CARE_FOR[purpose] ?? CARE;
    return this.#messages.send(
      phone,
      `ذهب اكسبرس: ${code} ${what}. صالح ${LIFE_MINUTES} دقائق. ${care}.`,
    );
  }

  /** يُحسب قبل فحصه وفي معاملة وحده، فلا تنفع المحاولات المتوازية ولا يمحوها رفض الطلب */
  async assertRight(phone: string, purpose: CodePurpose, typed: string, about = ""): Promise<void> {
    const code = codeIn(typed);
    const { assertAllowed, row } = await this.#db.asSystem(async (tx) => {
      const assertAllowed = await countTry(tx, phone, purpose);
      const [row] = await tx
        .update(phoneCodes)
        .set({ tries: sql`${phoneCodes.tries} + 1` })
        .where(and(isFor(phone, purpose), lt(phoneCodes.tries, MOST_TRIES)))
        .returning();
      return { assertAllowed, row };
    });
    assertAllowed();
    if (row?.codeHash !== this.#hash(phone, code, about)) {
      throw invalidField("code", "الرمز غير صحيح أو انتهى وقته. اطلب رمزاً جديداً");
    }
    await this.#db.asSystem((tx) => forgiveAttempt(tx, wrongKey(purpose, phone)));
  }

  async spend(
    tx: Tx,
    phone: string,
    purpose: CodePurpose,
    typed: string,
    about = "",
  ): Promise<void> {
    const code = codeIn(typed);
    const spent = await elevated(tx, () =>
      tx
        .delete(phoneCodes)
        .where(and(isFor(phone, purpose), eq(phoneCodes.codeHash, this.#hash(phone, code, about))))
        .returning({ phone: phoneCodes.phone }),
    );
    if (spent.length === 0) throw new AppError(409, "code_used", "استُعمل هذا الرمز. اطلب غيره");
  }

  /** ستة أرقام تُخمَّن من بصمتها، فتدخل فيها قيمة سرية لا توجد في القاعدة */
  #hash(phone: string, code: string, about: string): string {
    return fingerprint(`${phone}:${about}:${code}`, this.#key);
  }
}

/** لكل قسم يطلب رمزاً. الحدود في القاعدة، فتُعدّ معاً */
export function phoneCodesFor(app: Pick<App, "log">, db: Db, config: Config): PhoneCodes {
  if (config.SIGN_IN_CODES === "off") return new PasswordCodes(db);
  if (!codesByMessage(config)) return new AppCodes(db, config.SECRETS_KEYS);
  const messages = createMessages(config, new Signs(db));
  return new MessageCodes(db, messages, config.SECRETS_KEYS[0], (error) =>
    app.log.error(error, "message not sent"),
  );
}

const isFor = (phone: string, purpose: CodePurpose) =>
  and(
    eq(phoneCodes.phone, phone),
    eq(phoneCodes.purpose, purpose),
    gt(phoneCodes.expiresAt, sql`now()`),
  );
