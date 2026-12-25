import type { Me, SessionInfo, Stage } from "@dahab/shared";
import { requiresMfa, SECURITY_ACTIONS, type SecurityEvent } from "@dahab/shared";
import { and, desc, eq, gt, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { Db, Tx } from "../db/client.ts";
import {
  auditLog,
  branches,
  knownDevices,
  loginThrottle,
  processedRequests,
  recoveryCodes,
  regions,
  sessions,
  users,
} from "../db/schema.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { writeAudit } from "../lib/audit.ts";
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  matchTotp,
  newRecoveryCodes,
  newToken,
  newTotpSecret,
  sha256,
  verifyPassword,
} from "../lib/crypto.ts";
import { AppError, invalidField, notFound } from "../lib/errors.ts";
import { readSecrets, updateSecrets } from "./secrets.ts";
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

export const SESSION_HOURS = 12;
/** يعرف الجهاز سنة كاملة بعد آخر دخول منه */
export const DEVICE_DAYS = 365;

export interface Auth {
  sessionId: string;
  stage: Stage;
  actor: Actor;
  me: Me;
}

export class AuthService {
  readonly #db: Db;
  /** الأول للتشفير، وكلها لفك التشفير أثناء تبديل المفتاح */
  readonly #keys: [Buffer, ...Buffer[]];

  constructor(db: Db, keys: [Buffer, ...Buffer[]]) {
    this.#db = db;
    this.#keys = keys;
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
      const known = user && deviceToken ? await this.#findDevice(tx, user.id, deviceToken) : null;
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
    const audit = (tx: Tx, action: "auth.login" | "auth.login_failed" | "auth.locked") =>
      user
        ? writeAudit(tx, meta, {
            actor: action === "auth.login" ? user : null,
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

    const token = newToken();
    const device = await this.#db.asSystem(async (tx) => {
      await this.#assertUsable(tx, user);
      await clearAttempts(tx, key);
      if (!known) await forgiveAttempt(tx, keys.phone);
      await tx.insert(sessions).values({
        userId: user.id,
        tokenHash: sha256(token),
        ip: meta.ip,
        userAgent: meta.userAgent,
        expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
      });
      await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
      await audit(tx, "auth.login");
      const complete = !user.mfaEnabledAt && !user.mustChangePassword && !requiresMfa(user.role);
      return complete ? this.#rememberDevice(tx, user.id) : null;
    });
    return { token, device };
  }

  async #findDevice(tx: Tx, userId: string, token: string): Promise<string | null> {
    const [row] = await tx
      .update(knownDevices)
      .set({ lastUsedAt: new Date() })
      .where(and(eq(knownDevices.userId, userId), eq(knownDevices.tokenHash, sha256(token))))
      .returning({ id: knownDevices.id });
    return row?.id ?? null;
  }

  async #rememberDevice(tx: Tx, userId: string): Promise<string> {
    const token = newToken();
    await tx.insert(knownDevices).values({ userId, tokenHash: sha256(token) });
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

  /** يُستدعى مع كل طلب، فيسري إيقاف الحساب أو تغيير دوره فوراً */
  resolve(token: string): Promise<Auth | null> {
    return this.#db.asSystem(async (tx) => {
      const [row] = await tx
        .select({
          session: sessions,
          user: users,
          branch: branches,
          region: regions,
        })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .leftJoin(branches, eq(branches.id, users.branchId))
        .leftJoin(regions, eq(regions.id, users.regionId))
        .where(
          and(
            eq(sessions.tokenHash, sha256(token)),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, sql`now()`),
          ),
        );
      const placeStopped =
        (row?.user.branchId != null && !row.branch?.isActive) ||
        (row?.user.regionId != null && !row.region?.isActive);
      if (!row?.user.isActive || placeStopped) return null;
      const { session, user, branch, region } = row;

      // نحدّث وقت آخر نشاط مرة في الدقيقة على الأكثر، لا مع كل طلب
      if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
        await tx
          .update(sessions)
          .set({ lastSeenAt: new Date() })
          .where(eq(sessions.id, session.id));
      }

      const mfaEnabled = user.mfaEnabledAt !== null;
      let stage: Stage = "ready";
      if (mfaEnabled && !session.mfaPassedAt) stage = "mfa";
      else if (user.mustChangePassword) stage = "change_password";
      else if (!mfaEnabled && requiresMfa(user.role)) stage = "setup_mfa";

      const { id, fullName, phone, role, scope, regionId, branchId, stationId } = user;
      return {
        sessionId: session.id,
        stage,
        actor: {
          id,
          fullName,
          role,
          scope,
          regionId,
          branchId,
          branchRegionId: branch?.regionId ?? null,
          stationId,
        },
        me: {
          stage,
          user: {
            id,
            fullName,
            phone,
            role,
            scope,
            regionId,
            regionName: region?.name ?? null,
            branchId,
            branchName: branch?.name ?? null,
            mfaEnabled,
          },
        },
      };
    });
  }

  /** يرجع رمز الجهاز الذي اكتمل الدخول منه */
  async verifyMfa(auth: Auth, code: string, meta: RequestMeta): Promise<string | null> {
    if (auth.stage !== "mfa") return null;
    const { actor } = auth;
    const key = mfaKey(actor.id);
    const failures = await this.#db.asSystem((tx) => reserveAttempt(tx, key));
    const audit = (action: "auth.locked" | "auth.mfa_failed") =>
      this.#db.asSystem((tx) => writeAudit(tx, meta, { ...ownEvent(actor), action }));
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
      return this.#rememberDevice(tx, actor.id);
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
    await writeAudit(tx, meta, { ...ownEvent(actor), action: "auth.recovery_code_used" });
    return true;
  }

  /** يولّد سراً جديداً غير مفعّل، ولا يعمل قبل تأكيده برمز صحيح */
  async startMfaSetup(
    auth: Auth,
    password: string | undefined,
    meta: RequestMeta,
  ): Promise<{ secret: string; uri: string }> {
    // في الدخول الأول كُتبت كلمة السر قبل لحظات. بعده قد يكون الجهاز بيد شخص آخر
    if (auth.stage === "ready")
      await this.#checkPassword(auth.actor, password ?? "", "password", meta);
    if (auth.me.user.mfaEnabled) {
      throw new AppError(409, "mfa_enabled", "التحقق بخطوتين مفعّل أصلاً");
    }
    const secret = newTotpSecret();
    await this.#db.asSystem((tx) =>
      updateSecrets(tx, auth.actor.id, {
        totpSecret: encryptSecret(secret, this.#keys[0]),
        totpLastStep: null,
      }),
    );
    const issuer = encodeURIComponent("ذهب اكسبرس");
    const uri = `otpauth://totp/${issuer}:${auth.me.user.phone}?secret=${secret}&issuer=${issuer}`;
    return { secret, uri };
  }

  enableMfa(
    auth: Auth,
    code: string,
    meta: RequestMeta,
  ): Promise<{ recoveryCodes: string[]; device: string }> {
    const { actor } = auth;
    return this.#db.asSystem(async (tx) => {
      const secrets = await readSecrets(tx, actor.id);
      const [user] = await tx.select().from(users).where(eq(users.id, actor.id));
      if (!secrets?.totpSecret || user?.mfaEnabledAt) {
        throw new AppError(409, "mfa_not_started", "ابدأ إعداد التحقق بخطوتين من جديد");
      }
      const step = matchTotp(decryptSecret(secrets.totpSecret, this.#keys), code, null);
      if (step === null) throw invalidField("code", "الرمز غير صحيح. تأكد أن وقت الهاتف مضبوط");

      const now = new Date();
      await tx.update(users).set({ mfaEnabledAt: now }).where(eq(users.id, actor.id));
      await updateSecrets(tx, actor.id, { totpLastStep: step, mfaResetBy: null });
      await tx.update(sessions).set({ mfaPassedAt: now }).where(eq(sessions.id, auth.sessionId));
      await this.#revokeOthers(tx, auth);
      const codes = newRecoveryCodes();
      await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, actor.id));
      await tx
        .insert(recoveryCodes)
        .values(codes.map((c) => ({ userId: actor.id, codeHash: sha256(c) })));
      await writeAudit(tx, meta, { ...ownEvent(actor), action: "auth.mfa_enabled" });
      return { recoveryCodes: codes, device: await this.#rememberDevice(tx, actor.id) };
    });
  }

  async changePassword(
    auth: Auth,
    current: string,
    next: string,
    meta: RequestMeta,
  ): Promise<void> {
    const { actor } = auth;
    await this.#checkPassword(actor, current, "currentPassword", meta);
    if (next === current) throw invalidField("newPassword", "اختر كلمة سر مختلفة عن الحالية");

    const passwordHash = await hashPassword(next);
    await this.#db.asSystem(async (tx) => {
      await updateSecrets(tx, actor.id, { passwordHash, passwordIssuedBy: null });
      await tx.update(users).set({ mustChangePassword: false }).where(eq(users.id, actor.id));
      await this.#revokeOthers(tx, auth);
      await writeAudit(tx, meta, { ...ownEvent(actor), action: "auth.password_changed" });
    });
  }

  /** يتأكد أن من أمام الجهاز هو صاحب الحساب، قبل أي تغيير على أمانه */
  async #checkPassword(actor: Actor, password: string, field: string, meta: RequestMeta) {
    const key = `password:${actor.id}`;
    const { failures, secrets } = await this.#db.asSystem(async (tx) => ({
      failures: await reserveAttempt(tx, key),
      secrets: await readSecrets(tx, actor.id),
    }));
    if (failures > MAX_FAILURES) throw tooMany();
    if (!(await verifyPassword(secrets?.passwordHash ?? null, password))) {
      await this.#db.asSystem((tx) =>
        writeAudit(tx, meta, { ...ownEvent(actor), action: "auth.password_failed" }),
      );
      throw invalidField(field, "كلمة السر الحالية غير صحيحة");
    }
    await this.#db.asSystem((tx) => clearAttempts(tx, key));
  }

  /** ما جرى على أمان الحساب في آخر 30 يوماً، ليلاحظ صاحبه ما لم يفعله */
  securityEvents(auth: Auth): Promise<SecurityEvent[]> {
    return this.#db.asSystem(async (tx) => {
      const rows = await tx
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.entityId, auth.actor.id),
            inArray(auditLog.action, [...SECURITY_ACTIONS]),
            gt(auditLog.at, sql`now() - interval '30 days'`),
          ),
        )
        .orderBy(desc(auditLog.id))
        .limit(20);
      return rows.map(({ id, at, action, actorName, ip }) => ({
        id,
        at: at.toISOString(),
        action,
        actorName,
        ip,
      }));
    });
  }

  /** يحذف ما انتهى نفعه، حتى لا تكبر هذه الجداول بلا حد */
  cleanUp(): Promise<void> {
    const before = (days: number) => new Date(Date.now() - days * 86_400_000);
    return this.#db.asSystem(async (tx) => {
      await tx.delete(loginThrottle).where(lt(loginThrottle.lastAt, before(1)));
      await tx.delete(sessions).where(lt(sessions.expiresAt, before(30)));
      await tx.delete(knownDevices).where(lt(knownDevices.lastUsedAt, before(DEVICE_DAYS)));
      await tx.delete(processedRequests).where(lt(processedRequests.at, before(30)));
    });
  }

  #revokeOthers(tx: Tx, auth: Auth) {
    return tx
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(sessions.userId, auth.actor.id),
          ne(sessions.id, auth.sessionId),
          isNull(sessions.revokedAt),
        ),
      );
  }

  logout(auth: Auth, meta: RequestMeta): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, auth.sessionId));
      await writeAudit(tx, meta, { ...ownEvent(auth.actor), action: "auth.logout" });
    });
  }

  listSessions(auth: Auth): Promise<SessionInfo[]> {
    return this.#db.asSystem(async (tx) => {
      const rows = await tx
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, auth.actor.id),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, sql`now()`),
          ),
        )
        .orderBy(desc(sessions.lastSeenAt));
      return rows.map((s) => ({
        id: s.id,
        current: s.id === auth.sessionId,
        ip: s.ip,
        userAgent: s.userAgent,
        createdAt: s.createdAt.toISOString(),
        lastSeenAt: s.lastSeenAt.toISOString(),
      }));
    });
  }

  revokeSession(auth: Auth, id: string, meta: RequestMeta): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      const revoked = await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(
          and(eq(sessions.id, id), eq(sessions.userId, auth.actor.id), isNull(sessions.revokedAt)),
        )
        .returning({ id: sessions.id });
      if (revoked.length === 0) throw notFound("الجهاز");
      await writeAudit(tx, meta, { ...ownEvent(auth.actor), action: "auth.session_revoked" });
    });
  }
}

/** حدث يخص صاحب الحساب نفسه */
function ownEvent(actor: Actor) {
  return {
    actor,
    entity: { id: actor.id, label: actor.fullName },
    regionId: actor.regionId,
    branchId: actor.branchId,
  };
}
