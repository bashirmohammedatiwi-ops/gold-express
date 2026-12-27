/** دخول تطبيق التاجر: كلمة سر، ورمز للجهاز الجديد ولاختيار الكلمة */
import type { memberLoginBody } from "@dahab/shared";
import { and, eq, or } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchantMembers, merchantPeople } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { hashPassword, verifyPassword } from "../../lib/crypto.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import {
  clearAttempts,
  forgiveAttempt,
  loginKeys,
  MAX_FAILURES,
  reserveAcrossAddresses,
  reserveAttempt,
  tooMany,
} from "../auth/throttle.ts";
import { AppCodes } from "./app-codes.ts";
import { claimAccounts, join } from "./joining.ts";
import {
  appStep,
  type LoginStep,
  linksApp,
  onDevice,
  onNewDevice,
  replaceTemporary,
  type SignedIn,
  stepOf,
} from "./login-steps.ts";
import { enter, findMemberDevice, forgetDevices, type MemberAuth } from "./member-sessions.ts";
import type { PhoneCodes } from "./phone-codes.ts";
import { IS_INVITED, IS_WORKING } from "./places.ts";
import { assertTemporaryWorks } from "./temporary-password.ts";

export class MemberLogin {
  readonly #db: Db;
  readonly #codes: PhoneCodes;

  constructor(db: Db, codes: PhoneCodes) {
    this.#db = db;
    this.#codes = codes;
  }

  /** الجواب واحد، سواء كان للرقم حساب أم لا */
  async askForPassword(phone: string, meta: RequestMeta): Promise<void> {
    await this.#codes.reserve(phone, "password", meta.ip);
    const isKnown = await this.#db.asSystem((tx) => hasPlace(tx, phone));
    await this.#codes.sendIfKnown(phone, "password", isKnown);
  }

  /** كلمة جديدة تُخرجه من كل أجهزته: قد يكون سبب تغييرها هاتفاً ضائعاً */
  async setPassword(
    input: { phone: string; code: string; password: string },
    meta: RequestMeta,
  ): Promise<SignedIn> {
    const { phone, code } = input;
    await this.#codes.assertRight(phone, "password", code);
    const passwordHash = await hashPassword(input.password);
    return this.#db.asSystem(async (tx) => {
      await this.#codes.spend(tx, phone, "password", code);
      const person = onlyRow(
        await tx
          .insert(merchantPeople)
          .values({ phone, passwordHash })
          .onConflictDoUpdate({
            target: merchantPeople.phone,
            set: { passwordHash, temporaryUntil: null },
          })
          .returning({ id: merchantPeople.id, phone: merchantPeople.phone }),
      );
      await forgetDevices(tx, person.id);
      await claimAccounts(tx, person, meta);
      return onNewDevice(tx, person, meta);
    });
  }

  /** من أين يأتي رمزه. تطبيقه يسأل قبل الدخول، فيشرح لمن نسي كلمته ما يفعله */
  get codeFrom() {
    return this.#codes.from;
  }

  /** دخل، ولم يبق عليه شيء */
  get done() {
    return stepOf(this.#codes).answer;
  }

  /** إذا لم يدخل بعد، فالجواب ما بقي عليه */
  async login(
    { phone, password, code, newPassword }: z.output<typeof memberLoginBody>,
    deviceToken: string | undefined,
    meta: RequestMeta,
  ): Promise<SignedIn | LoginStep> {
    const keys = loginKeys(`merchant:${phone}`, meta.ip);
    const { person, known, key, failures } = await this.#db.asSystem(async (tx) => {
      const [person] = await tx
        .select()
        .from(merchantPeople)
        .where(eq(merchantPeople.phone, phone));
      const known = person ? await findMemberDevice(tx, person.id, deviceToken) : null;
      const key = known ? `login:device:${known}` : keys.address;
      if (!known) await reserveAcrossAddresses(tx, keys.phone);
      return { person, known, key, failures: await reserveAttempt(tx, key) };
    });
    if (failures > MAX_FAILURES) throw tooMany();
    if (!(await verifyPassword(person?.passwordHash ?? null, password)) || !person) {
      throw new AppError(401, "bad_credentials", "رقم الموبايل أو كلمة السر غير صحيحة");
    }
    await this.#db.asSystem(async (tx) => {
      await clearAttempts(tx, key);
      if (!known) await forgiveAttempt(tx, keys.phone);
    });
    if (person.temporaryUntil) {
      assertTemporaryWorks(person.temporaryUntil);
      if (newPassword === undefined) {
        const links = await linksApp(this.#db, this.#codes, phone);
        return stepOf(this.#codes, { needsPassword: true, linksApp: links });
      }
      await replaceTemporary(this.#db, person, { password, newPassword });
    }
    if (this.#codes instanceof AppCodes) {
      return appStep(this.#db, this.#codes, person, { known, code }, meta);
    }
    if (known) return this.#db.asSystem((tx) => onDevice(tx, person, known));
    if (code === undefined) {
      await this.#codes.reserve(phone, "device", meta.ip);
      await this.#codes.send(phone, "device");
      return stepOf(this.#codes, { needsCode: true });
    }
    await this.#codes.assertRight(phone, "device", code);
    return this.#db.asSystem(async (tx) => {
      await this.#codes.spend(tx, phone, "device", code);
      return onNewDevice(tx, person, meta);
    });
  }

  /** يقبل دعوة وصلت هاتفه الذي أثبته */
  accept(auth: MemberAuth, memberId: number, meta: RequestMeta): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      const isMine = and(
        eq(merchantMembers.id, memberId),
        eq(merchantMembers.phone, auth.phone),
        IS_INVITED,
      );
      if ((await join(tx, isMine, auth.personId, meta)) === 0) throw notFound("الدعوة");
      await enter(tx, auth.sessionId, memberId);
    });
  }
}

const hasPlace = async (tx: Tx, phone: string): Promise<boolean> => {
  const [place] = await tx
    .select({ id: merchantMembers.id })
    .from(merchantMembers)
    .where(and(eq(merchantMembers.phone, phone), or(IS_WORKING, IS_INVITED)))
    .limit(1);
  return place !== undefined;
};
