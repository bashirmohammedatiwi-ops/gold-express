import type { Me, SessionInfo, Stage } from "@dahab/shared";
import { requiresMfa } from "@dahab/shared";
import { and, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import type { Db, Tx } from "../db/client.ts";
import { branches, loginThrottle, recoveryCodes, regions, sessions, users } from "../db/schema.ts";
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

export const SESSION_HOURS = 12;
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

export interface Auth {
  sessionId: string;
  stage: Stage;
  actor: Actor;
  me: Me;
}

const tooMany = () =>
  new AppError(429, "locked", `محاولات كثيرة. انتظر ${LOCK_MINUTES} دقيقة ثم حاول مرة ثانية`);

/**
 * يحجز محاولة قبل فحصها، فلا تنفع المحاولات المتوازية في تجاوز الحد.
 * يرجع عدد المحاولات الفاشلة ضمن المدة الحالية.
 */
async function reserveAttempt(tx: Tx, key: string): Promise<number> {
  const expired = sql`${loginThrottle.since} < now() - make_interval(mins => ${LOCK_MINUTES})`;
  const [row] = await tx
    .insert(loginThrottle)
    .values({ key, failures: 1 })
    .onConflictDoUpdate({
      target: loginThrottle.key,
      set: {
        failures: sql`case when ${expired} then 1 else ${loginThrottle.failures} + 1 end`,
        since: sql`case when ${expired} then now() else ${loginThrottle.since} end`,
      },
    })
    .returning({ failures: loginThrottle.failures });
  return row?.failures ?? 1;
}

const clearAttempts = (tx: Tx, key: string) =>
  tx.delete(loginThrottle).where(eq(loginThrottle.key, key));

export class AuthService {
  readonly #db: Db;
  readonly #secretsKey: Buffer;

  constructor(db: Db, secretsKey: Buffer) {
    this.#db = db;
    this.#secretsKey = secretsKey;
  }

  async login(phone: string, password: string, meta: RequestMeta): Promise<string> {
    const key = `login:${phone}`;
    const { failures, user } = await this.#db.asSystem(async (tx) => ({
      failures: await reserveAttempt(tx, key),
      user: (await tx.select().from(users).where(eq(users.phone, phone)))[0],
    }));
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
    const valid = await verifyPassword(user?.passwordHash ?? null, password);
    if (!user || !valid) {
      await this.#db.asSystem((tx) => audit(tx, "auth.login_failed"));
      throw new AppError(401, "bad_credentials", "رقم الموبايل أو كلمة السر غير صحيحة");
    }

    const token = newToken();
    await this.#db.asSystem(async (tx) => {
      await this.#assertUsable(tx, user);
      await clearAttempts(tx, key);
      await tx.insert(sessions).values({
        userId: user.id,
        tokenHash: sha256(token),
        ip: meta.ip,
        userAgent: meta.userAgent,
        expiresAt: new Date(Date.now() + SESSION_HOURS * 3_600_000),
      });
      await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
      await audit(tx, "auth.login");
    });
    return token;
  }

  async #assertUsable(tx: Tx, user: typeof users.$inferSelect): Promise<void> {
    if (!user.isActive) {
      throw new AppError(403, "inactive", "حسابك متوقف. راجع مديرك");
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
      if (!row?.user.isActive || (row.user.branchId !== null && !row.branch?.isActive)) return null;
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

  async verifyMfa(auth: Auth, code: string, meta: RequestMeta): Promise<void> {
    if (auth.stage !== "mfa") return;
    const { actor } = auth;
    const key = `mfa:${actor.id}`;
    const failures = await this.#db.asSystem((tx) => reserveAttempt(tx, key));
    if (failures > MAX_FAILURES) {
      if (failures === MAX_FAILURES + 1) {
        await this.#db.asActor(actor, (tx) =>
          writeAudit(tx, meta, { ...ownEvent(actor), action: "auth.locked" }),
        );
      }
      throw tooMany();
    }

    const ok = await this.#db.asActor(actor, async (tx) => {
      if (!(await this.#consumeCode(tx, actor, code, meta))) return false;
      await clearAttempts(tx, key);
      await tx
        .update(sessions)
        .set({ mfaPassedAt: new Date() })
        .where(eq(sessions.id, auth.sessionId));
      return true;
    });
    if (!ok) throw invalidField("code", "الرمز غير صحيح أو انتهى وقته");
  }

  /** كل رمز يُقبل مرة واحدة. قفل الصف يمنع استعماله من طلبين معاً */
  async #consumeCode(tx: Tx, actor: Actor, code: string, meta: RequestMeta): Promise<boolean> {
    const [user] = await tx.select().from(users).where(eq(users.id, actor.id)).for("update");
    if (!user?.totpSecret) return false;

    const secret = decryptSecret(user.totpSecret, this.#secretsKey);
    const step = matchTotp(secret, code, user.totpLastStep);
    if (step !== null) {
      await tx.update(users).set({ totpLastStep: step }).where(eq(users.id, user.id));
      return true;
    }
    const used = await tx
      .update(recoveryCodes)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(recoveryCodes.userId, user.id),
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
  async startMfaSetup(auth: Auth): Promise<{ secret: string; uri: string }> {
    const secret = newTotpSecret();
    await this.#db.asActor(auth.actor, async (tx) => {
      const updated = await tx
        .update(users)
        .set({ totpSecret: encryptSecret(secret, this.#secretsKey), totpLastStep: null })
        .where(and(eq(users.id, auth.actor.id), isNull(users.mfaEnabledAt)))
        .returning({ id: users.id });
      if (updated.length === 0) {
        throw new AppError(409, "mfa_enabled", "التحقق بخطوتين مفعّل أصلاً");
      }
    });
    const issuer = encodeURIComponent("ذهب اكسبرس");
    const uri = `otpauth://totp/${issuer}:${auth.me.user.phone}?secret=${secret}&issuer=${issuer}`;
    return { secret, uri };
  }

  enableMfa(auth: Auth, code: string, meta: RequestMeta): Promise<string[]> {
    const { actor } = auth;
    return this.#db.asActor(actor, async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.id, actor.id)).for("update");
      if (!user?.totpSecret || user.mfaEnabledAt) {
        throw new AppError(409, "mfa_not_started", "ابدأ إعداد التحقق بخطوتين من جديد");
      }
      const step = matchTotp(decryptSecret(user.totpSecret, this.#secretsKey), code, null);
      if (step === null) throw invalidField("code", "الرمز غير صحيح. تأكد أن وقت الهاتف مضبوط");

      const now = new Date();
      await tx
        .update(users)
        .set({ mfaEnabledAt: now, totpLastStep: step })
        .where(eq(users.id, actor.id));
      await tx.update(sessions).set({ mfaPassedAt: now }).where(eq(sessions.id, auth.sessionId));
      await this.#revokeOthers(tx, auth);
      const codes = newRecoveryCodes();
      await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, actor.id));
      await tx
        .insert(recoveryCodes)
        .values(codes.map((c) => ({ userId: actor.id, codeHash: sha256(c) })));
      await writeAudit(tx, meta, { ...ownEvent(actor), action: "auth.mfa_enabled" });
      return codes;
    });
  }

  async changePassword(
    auth: Auth,
    current: string,
    next: string,
    meta: RequestMeta,
  ): Promise<void> {
    const { actor } = auth;
    const key = `password:${actor.id}`;
    const { failures, stored } = await this.#db.asSystem(async (tx) => ({
      failures: await reserveAttempt(tx, key),
      stored: (
        await tx.select({ hash: users.passwordHash }).from(users).where(eq(users.id, actor.id))
      )[0],
    }));
    if (failures > MAX_FAILURES) throw tooMany();
    if (!(await verifyPassword(stored?.hash ?? null, current))) {
      throw invalidField("currentPassword", "كلمة السر الحالية غير صحيحة");
    }
    if (next === current) throw invalidField("newPassword", "اختر كلمة سر مختلفة عن الحالية");

    const passwordHash = await hashPassword(next);
    await this.#db.asActor(actor, async (tx) => {
      await clearAttempts(tx, key);
      await tx
        .update(users)
        .set({ passwordHash, mustChangePassword: false })
        .where(eq(users.id, actor.id));
      await this.#revokeOthers(tx, auth);
      await writeAudit(tx, meta, { ...ownEvent(actor), action: "auth.password_changed" });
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
    return this.#db.asActor(auth.actor, async (tx) => {
      await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, auth.sessionId));
      await writeAudit(tx, meta, { ...ownEvent(auth.actor), action: "auth.logout" });
    });
  }

  listSessions(auth: Auth): Promise<SessionInfo[]> {
    return this.#db.asActor(auth.actor, async (tx) => {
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
    return this.#db.asActor(auth.actor, async (tx) => {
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
