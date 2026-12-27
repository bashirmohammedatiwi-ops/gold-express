/** الدخول: كلمة السر، ثم رمز التحقق لمن يلزمه */
import { and, eq, isNull } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { branches, recoveryCodes, regions, sessions, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { aboutSelf, writeAudit } from "../../lib/audit.ts";
import {
  decryptSecret,
  encryptSecret,
  matchTotp,
  newToken,
  sha256,
  verifyPassword,
} from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { roleOf } from "../../lib/roles.ts";
import { askForDevice, findDevice, rememberDevice } from "./devices.ts";
import { readSecrets, updateSecrets } from "./secrets.ts";
import { type Auth, SESSION_HOURS } from "./sessions.service.ts";
import {
  clearAttempts,
  forgiveAttempt,
  loginKeys,
  MAX_FAILURES,
  mfaKey,
  reserveAcrossAddresses,
  reserveAttempt,
  tooMany,
} from "./throttle.ts";

type LoginAction = "auth.login" | "auth.device_asked" | "auth.login_failed" | "auth.locked";

export class LoginService {
  readonly #db: Db;
  /** الأول للتشفير، وكلها لفك التشفير أثناء تبديل المفتاح */
  readonly #keys: [Buffer, ...Buffer[]];

  /** الرسائل مغلقة: يوافق المدير على الهاتف الجديد للمندوب، مكان رمز يصله */
  readonly #managersApprove: boolean;

  constructor(
    db: Db,
    { keys, managersApprove }: { keys: [Buffer, ...Buffer[]]; managersApprove: boolean },
  ) {
    this.#db = db;
    this.#keys = keys;
    this.#managersApprove = managersApprove;
  }

  /** يرجع رمز الجلسة، ورمز الجهاز إذا اكتمل الدخول بلا خطوة ثانية */
  async login(
    phone: string,
    password: string,
    deviceToken: string | undefined,
    meta: RequestMeta,
  ): Promise<{ token: string; device: string | null }> {
    const keys = loginKeys(phone, meta.ip);
    const { user, secrets, failures, key, known } = await this.#db.asSystem(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.phone, phone));
      const known = user && deviceToken ? await findDevice(tx, user.id, deviceToken) : null;
      const key = known ? `login:device:${known}` : keys.address;
      if (!known) await reserveAcrossAddresses(tx, keys.phone);
      return {
        user,
        secrets: user && (await readSecrets(tx, user.id)),
        failures: await reserveAttempt(tx, key),
        key,
        known,
      };
    });
    const audit = (tx: Tx, action: LoginAction) =>
      user
        ? writeAudit(tx, meta, {
            actor: action === "auth.login" || action === "auth.device_asked" ? user : null,
            action,
            entity: { id: user.id, label: user.fullName },
            regionId: user.regionId,
            branchId: user.branchId,
          })
        : Promise.resolve();

    if (failures > MAX_FAILURES) {
      if (failures === MAX_FAILURES + 1) {
        await this.#db.asSystem((tx) => audit(tx, "auth.locked"));
      }
      throw tooMany();
    }
    const valid = await verifyPassword(secrets?.passwordHash ?? null, password);
    if (!user || !valid) {
      await this.#db.asSystem((tx) => audit(tx, "auth.login_failed"));
      throw new AppError(401, "bad_credentials", "رقم الموبايل أو كلمة السر غير صحيحة");
    }

    return this.#db.asSystem(async (tx) => {
      await this.#assertUsable(tx, user);
      await clearAttempts(tx, key);
      if (!known) await forgiveAttempt(tx, keys.phone);
      const { permissions, requiresMfa } = await roleOf(tx, user);
      // من يكتب رمزاً من تطبيقه كل مرة أثبت نفسه بأكثر من موافقة مديره
      const isUnproven = this.#managersApprove && !known && !user.mfaEnabledAt && !requiresMfa;
      const waits =
        isUnproven && permissions.includes("shipments.carry")
          ? await askForDevice(tx, user.id, deviceToken, meta.userAgent)
          : null;
      const token = await this.#openSession(tx, user.id, meta, waits?.requestId);
      await audit(tx, waits?.device ? "auth.device_asked" : "auth.login");
      if (waits) return { token, device: waits.device };
      const complete = !user.mfaEnabledAt && !user.mustChangePassword && !requiresMfa;
      return { token, device: complete ? await rememberDevice(tx, user.id) : null };
    });
  }

  async #openSession(
    tx: Tx,
    userId: string,
    meta: RequestMeta,
    deviceRequestId?: string,
  ): Promise<string> {
    const token = newToken();
    await tx.insert(sessions).values({
      userId,
      tokenHash: sha256(token),
      ip: meta.ip,
      userAgent: meta.userAgent,
      deviceRequestId,
      expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
    });
    await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
    return token;
  }

  async #assertUsable(tx: Tx, user: typeof users.$inferSelect): Promise<void> {
    if (!user.isActive) {
      throw new AppError(403, "inactive", "حسابك متوقف. راجع مديرك");
    }
    if (user.regionId !== null) {
      const [region] = await tx.select().from(regions).where(eq(regions.id, user.regionId));
      if (!region?.isActive) throw new AppError(403, "inactive", "إقليمك متوقف. راجع الإدارة");
    }
    if (user.branchId === null) return;
    const [branch] = await tx.select().from(branches).where(eq(branches.id, user.branchId));
    if (!branch?.isActive) throw new AppError(403, "inactive", "فرعك متوقف حالياً. راجع الإدارة");
  }

  /** يرجع رمز الجهاز الذي اكتمل الدخول منه */
  async verifyMfa(auth: Auth, code: string, meta: RequestMeta): Promise<string | null> {
    if (auth.stage !== "mfa") return null;
    const { actor } = auth;
    const key = mfaKey(actor.id);
    const failures = await this.#db.asSystem((tx) => reserveAttempt(tx, key));
    const audit = (action: "auth.locked" | "auth.mfa_failed") =>
      this.#db.asSystem((tx) => writeAudit(tx, meta, { ...aboutSelf(actor), actor: null, action }));
    if (failures > MAX_FAILURES) {
      if (failures === MAX_FAILURES + 1) await audit("auth.locked");
      throw tooMany();
    }

    const device = await this.#db.asSystem(async (tx) => {
      if (!(await this.#consumeCode(tx, actor, code, meta))) return null;
      await clearAttempts(tx, key);
      await tx
        .update(sessions)
        .set({ mfaPassedAt: new Date() })
        .where(eq(sessions.id, auth.sessionId));
      return rememberDevice(tx, actor.id);
    });
    if (!device) {
      // كلمة السر كانت صحيحة، فهذه أقوى علامة على أنها مسروقة
      await audit("auth.mfa_failed");
      throw invalidField("code", "الرمز غير صحيح أو انتهى وقته");
    }
    return device;
  }

  /** كل رمز يُقبل مرة واحدة. قفل صف الأسرار يمنع استعماله من طلبين معاً */
  async #consumeCode(tx: Tx, actor: Actor, code: string, meta: RequestMeta): Promise<boolean> {
    const secrets = await readSecrets(tx, actor.id);
    if (!secrets?.totpSecret) return false;

    const secret = decryptSecret(secrets.totpSecret, this.#keys);
    const step = matchTotp(secret, code, secrets.totpLastStep);
    if (step !== null) {
      // إعادة التشفير مع كل دخول تنقل الأسرار إلى المفتاح الجديد وحدها
      const totpSecret = encryptSecret(secret, this.#keys[0]);
      await updateSecrets(tx, actor.id, { totpLastStep: step, totpSecret });
      return true;
    }
    const used = await tx
      .update(recoveryCodes)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(recoveryCodes.userId, actor.id),
          eq(recoveryCodes.codeHash, sha256(code)),
          isNull(recoveryCodes.usedAt),
        ),
      )
      .returning({ id: recoveryCodes.id });
    if (used.length === 0) return false;
    await writeAudit(tx, meta, { ...aboutSelf(actor), action: "auth.recovery_code_used" });
    return true;
  }
}
