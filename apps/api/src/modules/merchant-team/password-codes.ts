/**
 * الرموز مطفأة (SIGN_IN_CODES=off): يؤكد صاحب الحساب بكلمة سره ما كان يؤكده برمز. ما يخرج به ماله
 * توافق عليه الإدارة العامة بعد مكالمة، كما لو كان الرمز من تطبيق المصادقة.
 */
import { eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { merchantPeople } from "../../db/schema/index.ts";
import { verifyPassword } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { forgiveAttempt } from "../auth/throttle.ts";
import { type CodePurpose, countTry, wrongKey } from "./code-limits.ts";
import { assertNotInPerson, isWaitingForUs } from "./code-rules.ts";
import type { PhoneCodes } from "./phone-codes.ts";

export class PasswordCodes implements PhoneCodes {
  readonly from = "password";
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** لا شيء يُرسل: الكلمة يعرفها صاحبها */
  async reserve(_phone: string, purpose: CodePurpose): Promise<void> {
    assertNotInPerson(purpose);
  }
  async send(): Promise<void> {}
  async sendIfKnown(): Promise<void> {}

  async assertRight(phone: string, purpose: CodePurpose, password: string): Promise<void> {
    assertNotInPerson(purpose);
    const { assertAllowed, person, isHeld } = await this.#db.asSystem(async (tx) => ({
      assertAllowed: await countTry(tx, phone, purpose),
      person: (await tx.select().from(merchantPeople).where(eq(merchantPeople.phone, phone)))[0],
      isHeld: await isWaitingForUs(tx, phone),
    }));
    assertAllowed();
    if (isHeld) throw new AppError(409, "owner_held", "ينتظر حسابه موافقة الإدارة العامة");
    const isHis = await verifyPassword(person?.passwordHash ?? null, password);
    if (!isHis || person?.temporaryUntil) throw invalidField("code", "كلمة السر غير صحيحة");
    await this.#db.asSystem((tx) => forgiveAttempt(tx, wrongKey(purpose, phone)));
  }

  /** الكلمة لا تُستهلك. فُحصت قبل لحظة في الطلب نفسه */
  async spend(): Promise<void> {}
}
