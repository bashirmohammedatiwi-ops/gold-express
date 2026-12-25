/** أمان الحساب: كلمة السر والخطوتان وما جرى عليهما */

import type { SecurityEvent } from "@dahab/shared";
import { SECURITY_ACTIONS } from "@dahab/shared";
import { and, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { auditLog, recoveryCodes, sessions, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { aboutSelf, writeAudit } from "../../lib/audit.ts";
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  matchTotp,
  newRecoveryCodes,
  newTotpSecret,
  sha256,
  verifyPassword,
} from "../../lib/crypto.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { rememberDevice } from "./devices.ts";
import { endSessions, readSecrets, updateSecrets } from "./secrets.ts";
import type { Auth } from "./sessions.service.ts";
import { clearAttempts, MAX_FAILURES, reserveAttempt, tooMany } from "./throttle.ts";

export class AccountService {
  readonly #db: Db;
  /** الأول للتشفير، وكلها لفك التشفير أثناء تبديل المفتاح */
  readonly #keys: [Buffer, ...Buffer[]];

  constructor(db: Db, keys: [Buffer, ...Buffer[]]) {
    this.#db = db;
    this.#keys = keys;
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
      await endSessions(tx, actor.id, { except: auth.sessionId });
      const codes = newRecoveryCodes();
      await tx.delete(recoveryCodes).where(eq(recoveryCodes.userId, actor.id));
      await tx
        .insert(recoveryCodes)
        .values(codes.map((c) => ({ userId: actor.id, codeHash: sha256(c) })));
      await writeAudit(tx, meta, { ...aboutSelf(actor), action: "auth.mfa_enabled" });
      return { recoveryCodes: codes, device: await rememberDevice(tx, actor.id) };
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
      await endSessions(tx, actor.id, { except: auth.sessionId });
      await writeAudit(tx, meta, { ...aboutSelf(actor), action: "auth.password_changed" });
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
        writeAudit(tx, meta, { ...aboutSelf(actor), action: "auth.password_failed" }),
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
}
