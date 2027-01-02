/**
 * الدخول إلى بوابة شركات التوصيل: كلمة سر، ورمز إلى الهاتف للجهاز الجديد ولاختيار الكلمة.
 * والرسائل مغلقة، يدخل أول مرة بكلمة مؤقتة ويبدلها، ولا رمز: لا مال يخرج من هذه البوابة.
 */
import type { MemberLogin, memberLoginBody } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { carrierUsers, merchants } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { hashPassword, verifyPassword } from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import {
  clearAttempts,
  forgiveAttempt,
  loginKeys,
  MAX_FAILURES,
  reserveAcrossAddresses,
  reserveAttempt,
  tooMany,
} from "../auth/throttle.ts";
import type { PhoneCodes } from "../merchant-team/phone-codes.ts";
import {
  addDevice,
  forgetDevices,
  knownDevice,
  MAY_ENTER,
  openSession,
  type UserRow,
} from "./carrier-sessions.ts";

export interface SignedIn {
  token: string;
  /** null: دخل من جهاز نعرفه */
  device: string | null;
}
/** عدّاد البوابة وحده، فمن يخمّن هنا لا يُبطئ دخوله تاجراً أو موظفاً */
export const throttleName = (phone: string): string => `carrier:${phone}`;

export class CarrierLogin {
  readonly #db: Db;
  readonly #codes: PhoneCodes;

  constructor(db: Db, codes: PhoneCodes) {
    this.#db = db;
    this.#codes = codes;
  }

  /** تسأله الشاشة قبل الدخول، فتشرح لمن نسي كلمته ما يفعله */
  get codeFrom() {
    return this.#codes.from;
  }

  answer(left: Partial<MemberLogin> = {}): MemberLogin {
    return {
      ...{ needsCode: false, needsPassword: false, linksApp: false, setup: null },
      needsApproval: false,
      ...{ codeFrom: this.#codes.from, ...left },
    };
  }

  /** الجواب واحد، سواء كان للرقم مكان هنا أم لا */
  async askForPassword(phone: string, meta: RequestMeta): Promise<void> {
    await this.#codes.reserve(phone, "carrier_password", meta.ip);
    const user = await this.#db.asSystem((tx) => userAt(tx, phone));
    await this.#codes.sendIfKnown(phone, "carrier_password", user !== null);
  }

  /** كلمة جديدة تُخرجه من كل أجهزته: قد يكون سببها هاتفاً ضائعاً */
  async setPassword(
    { phone, code, password }: { phone: string; code: string; password: string },
    meta: RequestMeta,
  ): Promise<SignedIn> {
    await this.#codes.assertRight(phone, "carrier_password", code);
    const passwordHash = await hashPassword(password);
    return this.#db.asSystem(async (tx) => {
      await this.#codes.spend(tx, phone, "carrier_password", code);
      const user = await userAt(tx, phone);
      if (!user) throw notInvited();
      await choosePassword(tx, user, passwordHash, meta);
      return onNewDevice(tx, user.id);
    });
  }

  /** إذا لم يدخل بعد، فالجواب ما بقي عليه */
  async login(
    { phone, password, code, newPassword }: z.output<typeof memberLoginBody>,
    deviceToken: string | undefined,
    meta: RequestMeta,
  ): Promise<SignedIn | MemberLogin> {
    const { user, known } = await this.#checkPassword(phone, password, deviceToken, meta);
    if (user.temporaryUntil) {
      if (user.temporaryUntil < new Date()) {
        throw new AppError(403, "temporary_ended", "انتهى وقت الكلمة المؤقتة. اطلب غيرها");
      }
      if (newPassword === undefined) return this.answer({ needsPassword: true });
      if (newPassword === password) throw invalidField("newPassword", "اختر كلمة غير المؤقتة");
      const passwordHash = await hashPassword(newPassword);
      return this.#db.asSystem(async (tx) => {
        const now = await userAt(tx, phone);
        // أُعطي كلمة أخرى في هذه اللحظة، أو بدّلها طلب قبل هذا
        if (now?.passwordHash !== user.passwordHash) {
          throw new AppError(409, "temporary_ended", "تبدلت الكلمة المؤقتة");
        }
        await choosePassword(tx, now, passwordHash, meta);
        return onNewDevice(tx, user.id);
      });
    }
    if (known) {
      return this.#db.asSystem(async (tx) => ({
        token: await openSession(tx, user.id, known),
        device: null,
      }));
    }
    if (this.#codes.from !== "message") return this.#db.asSystem((tx) => onNewDevice(tx, user.id));
    if (code === undefined) {
      await this.#codes.reserve(phone, "carrier_device", meta.ip);
      await this.#codes.send(phone, "carrier_device");
      return this.answer({ needsCode: true });
    }
    await this.#codes.assertRight(phone, "carrier_device", code);
    return this.#db.asSystem(async (tx) => {
      await this.#codes.spend(tx, phone, "carrier_device", code);
      return onNewDevice(tx, user.id);
    });
  }

  /** من لا مكان له هنا ومن أخطأ كلمته جوابهما واحد ووقتهما واحد */
  async #checkPassword(
    phone: string,
    password: string,
    deviceToken: string | undefined,
    meta: RequestMeta,
  ): Promise<{ user: UserRow; known: string | null }> {
    const keys = loginKeys(throttleName(phone), meta.ip);
    const { user, known, key, failures } = await this.#db.asSystem(async (tx) => {
      const user = await userAt(tx, phone);
      const known = user && (await knownDevice(tx, user.id, deviceToken));
      const key = known ? `login:device:${known}` : keys.address;
      if (!known) await reserveAcrossAddresses(tx, keys.phone);
      return { user, known, key, failures: await reserveAttempt(tx, key) };
    });
    if (failures > MAX_FAILURES) throw tooMany();
    if (!(await verifyPassword(user?.passwordHash ?? null, password)) || !user) {
      throw new AppError(401, "bad_credentials", "رقم الموبايل أو كلمة السر غير صحيحة");
    }
    await this.#db.asSystem(async (tx) => {
      await clearAttempts(tx, key);
      if (!known) await forgiveAttempt(tx, keys.phone);
    });
    return { user, known };
  }
}

const notInvited = () =>
  new AppError(403, "not_invited", "رقمك ليس في بوابة أي شركة الآن. اطلب من مديرك أن يضيفه");

async function userAt(tx: Tx, phone: string): Promise<UserRow | null> {
  const [user] = await tx
    .select()
    .from(carrierUsers)
    .where(and(eq(carrierUsers.phone, phone), MAY_ENTER))
    .for("no key update");
  return user ?? null;
}

const onNewDevice = async (tx: Tx, userId: string): Promise<SignedIn> => {
  const device = await addDevice(tx, userId);
  return { token: await openSession(tx, userId, device.id), device: device.token };
};

/** أول كلمة يختارها بنفسه تعني أنه بدأ العمل */
async function choosePassword(
  tx: Tx,
  user: UserRow,
  passwordHash: string,
  meta: RequestMeta,
): Promise<void> {
  await forgetDevices(tx, user.id);
  await tx
    .update(carrierUsers)
    .set({
      ...{ passwordHash, temporaryUntil: null, inviteEndsAt: null },
      joinedAt: user.joinedAt ?? new Date(),
    })
    .where(eq(carrierUsers.id, user.id));
  if (user.joinedAt) return;
  const [company] = await tx
    .select({ name: merchants.name })
    .from(merchants)
    .where(eq(merchants.id, user.carrierId));
  const carrierUser = { fullName: user.fullName, carrierName: company?.name ?? "" };
  await writeAudit(tx, meta, {
    ...{ actor: null, carrierUser, merchantId: user.carrierId, action: "carrier.user_joined" },
    entity: { id: user.carrierId, label: carrierUser.carrierName },
    after: { fullName: user.fullName, phone: user.phone },
  });
}
