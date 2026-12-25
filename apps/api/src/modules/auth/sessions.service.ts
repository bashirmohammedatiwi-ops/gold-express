/** الجلسات: من صاحب الطلب، وأي أجهزة دخل منها */
import type { Me, SessionInfo, Stage } from "@dahab/shared";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { branches, regions, roles, sessions, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { aboutSelf, writeAudit } from "../../lib/audit.ts";
import { sha256 } from "../../lib/crypto.ts";
import { notFound } from "../../lib/errors.ts";
import { countRequest } from "./request-rate.ts";

export const SESSION_HOURS = 12;

export interface Auth {
  sessionId: string;
  stage: Stage;
  actor: Actor;
  me: Me;
}

/** أول خطوة لم يكملها صاحب الجلسة بعد */
function stageOf(
  user: typeof users.$inferSelect,
  role: typeof roles.$inferSelect,
  session: typeof sessions.$inferSelect,
): Stage {
  const mfaEnabled = user.mfaEnabledAt !== null;
  if (mfaEnabled && !session.mfaPassedAt) return "mfa";
  if (user.mustChangePassword) return "change_password";
  return !mfaEnabled && role.requiresMfa ? "setup_mfa" : "ready";
}

export class SessionsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** يُستدعى مع كل طلب، فيسري إيقاف الحساب أو تغيير دوره فوراً */
  resolve(token: string): Promise<Auth | null> {
    return this.#db.asSystem(async (tx) => {
      const [row] = await tx
        .select({
          session: sessions,
          user: users,
          role: roles,
          branch: branches,
          region: regions,
        })
        .from(sessions)
        .innerJoin(users, eq(users.id, sessions.userId))
        .innerJoin(roles, eq(roles.key, users.role))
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
      const { session, user, role, branch, region } = row;
      await countRequest(tx, user.id);

      // نحدّث وقت آخر نشاط مرة في الدقيقة على الأكثر، لا مع كل طلب
      if (Date.now() - session.lastSeenAt.getTime() > 60_000) {
        await tx
          .update(sessions)
          .set({ lastSeenAt: new Date() })
          .where(eq(sessions.id, session.id));
      }

      const stage = stageOf(user, role, session);
      const { id, fullName, phone, scope, regionId, branchId, stationId } = user;
      return {
        sessionId: session.id,
        stage,
        actor: {
          id,
          fullName,
          role: role.key,
          permissions: role.permissions,
          grants: role.grants,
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
            role: role.key,
            roleLabel: role.label,
            requiresMfa: role.requiresMfa,
            permissions: role.permissions,
            scope,
            regionId,
            regionName: region?.name ?? null,
            branchId,
            branchName: branch?.name ?? null,
            mfaEnabled: user.mfaEnabledAt !== null,
          },
        },
      };
    });
  }

  list(auth: Auth): Promise<SessionInfo[]> {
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

  revoke(auth: Auth, id: string, meta: RequestMeta): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      const revoked = await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(
          and(eq(sessions.id, id), eq(sessions.userId, auth.actor.id), isNull(sessions.revokedAt)),
        )
        .returning({ id: sessions.id });
      if (revoked.length === 0) throw notFound("الجهاز");
      await writeAudit(tx, meta, { ...aboutSelf(auth.actor), action: "auth.session_revoked" });
    });
  }

  logout(auth: Auth, meta: RequestMeta): Promise<void> {
    return this.#db.asSystem(async (tx) => {
      await tx
        .update(sessions)
        .set({ revokedAt: new Date() })
        .where(eq(sessions.id, auth.sessionId));
      await writeAudit(tx, meta, { ...aboutSelf(auth.actor), action: "auth.logout" });
    });
  }
}
