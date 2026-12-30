/**
 * رموز صاحب الحساب من تطبيق المصادقة، ما دامت الرسائل مغلقة. الرمز واحد لكل غرض، ويُقبل مرة واحدة.
 * سره عند صاحبه منذ حضر إلى الفرع، ولا يراه موظفنا.
 */
import type { MfaSetup } from "@dahab/shared";
import { and, eq, isNotNull, isNull, lt, or } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { merchantMembers, merchantPeople, merchants } from "../../db/schema/index.ts";
import { decryptSecret, encryptSecret, matchTotp, newTotpSecret } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { forgiveAttempt } from "../auth/throttle.ts";
import { type CodePurpose, countTry, wrongKey } from "./code-limits.ts";
import type { PhoneCodes } from "./phone-codes.ts";

type Keys = readonly [Buffer, ...Buffer[]];
export type Person = typeof merchantPeople.$inferSelect;

/** يكفي لتنزيل تطبيق المصادقة والرجوع */
const SAME_SECRET_MS = 15 * 60_000;

const WRONG = "الرمز غير صحيح أو استُعمل. انتظر الرمز التالي في التطبيق واكتبه";
/** ما لا يثبته تطبيق المصادقة: كلمة منسية، ورقم جديد، ومبلغ يسمعه في مكالمة وليس مكتوباً مع الرمز */
const IN_PERSON: Partial<Record<CodePurpose, string>> = {
  password: "الكلمة المؤقتة يعطيها صاحب الحساب لموظفه، والفرع لصاحب الحساب",
  amount_change: "الرسائل مغلقة. قل له أن يوافق من تطبيقه، ولا تطلب منه رمزاً",
  new_phone: "يُنقل الحساب إلى رقم آخر بحضورك في الفرع ومعك هويتك",
  carrier_password: "الرسائل مغلقة. اطلب كلمة مؤقتة من مدير شركتك أو من ذهب اكسبرس",
};

export class AppCodes implements PhoneCodes {
  readonly from = "app";
  readonly #db: Db;
  readonly #keys: Keys;

  constructor(db: Db, keys: Keys) {
    this.#db = db;
    this.#keys = keys;
  }

  /** لا شيء يُرسل: الرمز أمام صاحبه الآن */
  async reserve(_phone: string, purpose: CodePurpose): Promise<void> {
    const refusal = IN_PERSON[purpose];
    if (refusal) throw new AppError(409, "in_person", refusal);
  }
  async send(): Promise<void> {}
  async sendIfKnown(): Promise<void> {}

  async assertRight(phone: string, purpose: CodePurpose, code: string): Promise<void> {
    await this.reserve(phone, purpose);
    const { assertAllowed, person, isHeld } = await this.#db.asSystem(async (tx) => ({
      assertAllowed: await countTry(tx, phone, purpose),
      person: await personAt(tx, phone),
      isHeld: purpose !== "device" && (await isWaitingForUs(tx, phone)),
    }));
    assertAllowed();
    if (isHeld) throw new AppError(409, "owner_held", "ينتظر حسابه موافقة الإدارة العامة");
    if (!person?.totpConfirmedAt || this.#stepOf(person, code) === null) {
      throw invalidField("code", WRONG);
    }
    await this.#db.asSystem((tx) => forgiveAttempt(tx, wrongKey(purpose, phone)));
  }

  /** الشرط في الكتابة نفسها، فلا يمر رمز واحد من طلبين معاً */
  spend(tx: Tx, phone: string, _purpose: CodePurpose, code: string): Promise<void> {
    return elevated(tx, async () => {
      const person = await personAt(tx, phone);
      const step = person && this.#stepOf(person, code);
      const spent = step
        ? await tx
            .update(merchantPeople)
            .set({ totpLastStep: step, totpSecret: this.#sealAgain(person) })
            .where(
              and(
                eq(merchantPeople.id, person.id),
                or(isNull(merchantPeople.totpLastStep), lt(merchantPeople.totpLastStep, step)),
              ),
            )
            .returning({ id: merchantPeople.id })
        : [];
      if (spent.length === 0) throw new AppError(409, "code_used", WRONG);
    });
  }

  /** سر لا يعمل قبل أول رمز صحيح منه. من رجع بعد قليل يجد ما ربطه، ثم يتبدل */
  async startSetup(tx: Tx, { id, phone, totpSecret, totpShownAt }: Person): Promise<MfaSetup> {
    const isRecent = totpShownAt !== null && totpShownAt.getTime() > Date.now() - SAME_SECRET_MS;
    const shown = isRecent && totpSecret ? decryptSecret(totpSecret, this.#keys) : null;
    const secret = shown ?? newTotpSecret();
    if (!shown) {
      await tx
        .update(merchantPeople)
        .set({
          totpSecret: encryptSecret(secret, this.#keys[0]),
          totpShownAt: new Date(),
          totpLastStep: null,
        })
        .where(eq(merchantPeople.id, id));
    }
    const issuer = encodeURIComponent("ذهب اكسبرس للتجار");
    return { secret, uri: `otpauth://totp/${issuer}:${phone}?secret=${secret}&issuer=${issuer}` };
  }

  async finishSetup(tx: Tx, { phone }: Person, code: string): Promise<void> {
    const person = await personAt(tx, phone);
    const step = person && this.#stepOf(person, code);
    if (!step)
      throw invalidField(
        "code",
        "الرمز غير صحيح. إذا ربطته مرتين فاستعمل الأخير، وتأكد أن وقت هاتفك مضبوط",
      );
    await tx
      .update(merchantPeople)
      .set({ totpLastStep: step, totpConfirmedAt: new Date() })
      .where(eq(merchantPeople.id, person.id));
  }

  #stepOf({ totpSecret, totpLastStep }: Person, code: string): number | null {
    if (!totpSecret) return null;
    return matchTotp(decryptSecret(totpSecret, this.#keys), code, totpLastStep);
  }

  /** كل استعمال ينقل السر إلى المفتاح الجديد وحده */
  #sealAgain({ totpSecret }: Person): string | null {
    return totpSecret && encryptSecret(decryptSecret(totpSecret, this.#keys), this.#keys[0]);
  }
}

async function personAt(tx: Tx, phone: string): Promise<Person | undefined> {
  const [person] = await tx
    .select()
    .from(merchantPeople)
    .where(eq(merchantPeople.phone, phone))
    .for("update");
  return person;
}

/** أي حساب يملكه هذا الرقم ولم توافق عليه الإدارة */
const isWaitingForUs = async (tx: Tx, phone: string): Promise<boolean> => {
  const [held] = await tx
    .select({ id: merchants.id })
    .from(merchantMembers)
    .innerJoin(merchants, eq(merchants.id, merchantMembers.merchantId))
    .where(
      and(
        eq(merchantMembers.phone, phone),
        eq(merchantMembers.job, "owner"),
        isNotNull(merchants.ownerHeldAt),
      ),
    )
    .limit(1);
  return held !== undefined;
};
