/** قراءة سجل التغييرات */
import type { AuditList, auditListQuery } from "@dahab/shared";
import { and, desc, eq, like, lt, or, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { auditLog, branchCovers, branches, roles } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { auditInScope } from "../../lib/scope.ts";

export class AuditService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof auditListQuery>, size = PAGE): Promise<AuditList> {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [auditInScope(actor)];
      if (query.group) conditions.push(like(auditLog.action, `${query.group}.%`));
      if (query.branchId) conditions.push(eq(auditLog.branchId, query.branchId));
      if (query.userId) {
        conditions.push(
          or(eq(auditLog.actorId, query.userId), eq(auditLog.entityId, query.userId)),
        );
      }
      if (query.cursor) conditions.push(lt(auditLog.id, query.cursor));

      const rows = await tx
        .select({ entry: auditLog, branchName: branches.name, coverRole: roles.label })
        .from(auditLog)
        .leftJoin(branches, eq(branches.id, auditLog.branchId))
        .leftJoin(branchCovers, eq(branchCovers.id, auditLog.coverId))
        .leftJoin(roles, eq(roles.key, branchCovers.role))
        .where(and(...conditions))
        .orderBy(desc(auditLog.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => row.entry.id, size);
      return {
        ...page,
        items: page.items.map(({ entry, branchName, coverRole }) => ({
          id: entry.id,
          at: entry.at.toISOString(),
          action: entry.action,
          actorName: entry.actorName,
          onSelf: entry.actorId !== null && entry.actorId === entry.entityId,
          entityLabel: entry.entityLabel,
          branchName,
          coverRole,
          before: entry.before,
          after: entry.after,
          ip: entry.ip,
        })),
      };
    });
  }
}
