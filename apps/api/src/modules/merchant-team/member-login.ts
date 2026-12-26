/** دخول تطبيق التاجر: كلمة سر، ورمز على الهاتف للجهاز الجديد ولاختيار الكلمة */
import { and, eq, or } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchantMembers, merchantPeople } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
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
import {
  addMemberDevice,
  enter,
  findMemberDevice,
  forgetDevices,
  type MemberAuth,
  openMemberSession,
} from "./member-sessions.ts";
import type { PhoneCodes } from "./phone-codes.ts";
import { IS_INVITED, IS_WORKING } from "./places.ts";

interface SignedIn {
  token: string;
  device: string | null;
}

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
          .onConflictDoUpdate({ target: merchantPeople.phone, set: { passwordHash } })
          .returning({ id: merchantPeople.id, phone: merchantPeople.phone }),
      );
      await forgetDevices(tx, person.id);
      await claimAccounts(tx, person, meta);
      const device = await addMemberDevice(tx, person.id, meta);
      return { token: await openMemberSession(tx, person, device.id), device: device.token };
    });
  }

  /** null يعني أن الكلمة صحيحة والجهاز جديد، فأُرسل رمز */
  async login(
    { phone, password, code }: { phone: string; password: string; code?: string | undefined },
    deviceToken: string | undefined,
    meta: RequestMeta,
  ): Promise<SignedIn | null> {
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
    const passed = async (tx: Tx) => {
      await clearAttempts(tx, key);
      if (!known) await forgiveAttempt(tx, keys.phone);
    };
    if (!known && code === undefined) {
      await this.#db.asSystem(passed);
      await this.#codes.reserve(phone, "device", meta.ip);
      await this.#codes.send(phone, "device");
      return null;
    }
    if (!known && code !== undefined) await this.#codes.assertRight(phone, "device", code);
    return this.#db.asSystem(async (tx) => {
      await passed(tx);
      if (known) return { token: await openMemberSession(tx, person, known), device: null };
      await this.#codes.spend(tx, phone, "device", code ?? "");
      const device = await addMemberDevice(tx, person.id, meta);
      return { token: await openMemberSession(tx, person, device.id), device: device.token };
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

/** صاحب الحساب سجلناه نحن برقمه، فإثبات الرقم يكفي. الموظف يقبل دعوته بنفسه */
const claimAccounts = (tx: Tx, person: { id: string; phone: string }, meta: RequestMeta) =>
  join(
    tx,
    and(eq(merchantMembers.phone, person.phone), eq(merchantMembers.job, "owner"), IS_INVITED),
    person.id,
    meta,
  );

async function join(
  tx: Tx,
  where: ReturnType<typeof and>,
  personId: string,
  meta: RequestMeta = NO_REQUEST,
): Promise<number> {
  const joined = await tx
    .update(merchantMembers)
    .set({ personId, joinedAt: new Date(), inviteEndsAt: null })
    .where(where)
    .returning();
  for (const member of joined) {
    await writeAudit(tx, meta, {
      actor: null,
      member,
      merchantId: member.merchantId,
      action: "team.joined",
      entity: { id: member.id, label: member.fullName },
    });
  }
  return joined.length;
}
