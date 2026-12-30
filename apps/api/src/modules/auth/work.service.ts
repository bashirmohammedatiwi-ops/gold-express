/** بأي عمل يعمل الآن: عمله الأصلي، أو فرع يغطيه. يختار بنفسه، ولا يجتمع الاثنان */
import { can, SCOPE_LABELS, type Work } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { branchCovers, branches, regions, roles, sessions, users } from "../../db/schema/index.ts";
import { coverAtWork } from "../../lib/accounts.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, aboutSelf, writeAudit } from "../../lib/audit.ts";
import { COVER_IS_AHEAD, COVER_IS_LIVE } from "../../lib/covers.ts";
import { AppError } from "../../lib/errors.ts";
import type { Auth } from "./sessions.service.ts";

export class WorkService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list({ actor }: Auth): Promise<Work> {
    return this.#db.asSystem(async (tx) => {
      const [home] = await tx
        .select({
          roleLabel: roles.label,
          scope: users.scope,
          branchName: branches.name,
          regionName: regions.name,
        })
        .from(users)
        .innerJoin(roles, eq(roles.key, users.role))
        .leftJoin(branches, eq(branches.id, users.branchId))
        .leftJoin(regions, eq(regions.id, users.regionId))
        .where(eq(users.id, actor.id));
      if (!home) throw new Error(`no user ${actor.id}`);
      const covers = await tx
        .select({
          id: branchCovers.id,
          role: roles,
          branchName: branches.name,
          startsOn: branchCovers.startsOn,
          endsOn: branchCovers.endsOn,
          isLive: COVER_IS_LIVE,
        })
        .from(branchCovers)
        .innerJoin(roles, eq(roles.key, branchCovers.role))
        .innerJoin(branches, eq(branches.id, branchCovers.branchId))
        .where(and(eq(branchCovers.userId, actor.id), COVER_IS_AHEAD, branches.isActive))
        .orderBy(asc(branchCovers.startsOn), asc(branchCovers.id));
      return {
        home: {
          roleLabel: home.roleLabel,
          place: home.branchName ?? home.regionName ?? SCOPE_LABELS[home.scope],
        },
        coverId: actor.coverId ?? null,
        covers: covers.map(({ role, ...cover }) => ({
          ...cover,
          roleLabel: role.label,
          handlesCash: can(role, "cash.receive"),
        })),
      };
    });
  }

  /** null يرجعه إلى عمله الأصلي */
  switchTo(auth: Auth, coverId: number | null, meta: RequestMeta): Promise<void> {
    const { actor, me, sessionId, chosenCoverId } = auth;
    return this.#db.asSystem(async (tx) => {
      if (coverId === chosenCoverId && coverId === (actor.coverId ?? null)) return;
      const cover = coverId === null ? null : await coverAtWork(tx, actor.id, coverId);
      if (coverId !== null && !cover) {
        throw new AppError(409, "cover_ended", "هذه التغطية انتهت، أو لم يبدأ يومها بعد");
      }
      if (cover?.role.requiresMfa && !me.user.mfaEnabled) {
        throw new AppError(
          409,
          "needs_mfa",
          `دور «${cover.role.label}» يحتاج التحقق بخطوتين. فعّله من «حسابي» ثم ارجع إلى هنا`,
        );
      }
      await tx.update(sessions).set({ coverId }).where(eq(sessions.id, sessionId));
      const log = (action: AuditEvent["action"], branchId: number | null, coverId: number) =>
        writeAudit(tx, meta, { ...aboutSelf(actor), action, branchId, coverId });
      // ما انتهى وحده لم يخرج منه بيده، فلا يُكتب أنه رجع منه
      if (actor.coverId) await log("user.cover_left", actor.branchId, actor.coverId);
      if (cover) await log("user.cover_worked", cover.branch.id, cover.id);
    });
  }
}
