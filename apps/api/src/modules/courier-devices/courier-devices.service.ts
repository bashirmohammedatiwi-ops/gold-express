/** هواتف المندوبين الجديدة: من ينتظر، وماذا قرر من يدير حسابه */
import type { DeviceRequest, deviceRequestsQuery, OwnDevice } from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  branches,
  deviceRequests,
  knownDevices,
  roles,
  sessions,
  users,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { usersInScope } from "../../lib/scope.ts";
import type { Auth } from "../auth/sessions.service.ts";
import { canManage, selectUsers } from "../users/user-record.ts";

/** مع users. من أُوقف، أو بُدلت كلمته بعد أن طلب، لم يعد ينتظر */
export const AWAITS_MANAGER = and(
  eq(users.isActive, true),
  isNull(deviceRequests.decidedAt),
  isNotNull(deviceRequests.tokenHash),
);

export class CourierDevices {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** الأقدم أولاً، لمن يستطيع أن يقرر فيها وحدها */
  waiting(actor: Actor, query: z.output<typeof deviceRequestsQuery>): Promise<DeviceRequest[]> {
    return this.#db.asActor(actor, async (tx) => {
      const requests = await elevated(tx, () =>
        tx
          .select({ request: deviceRequests })
          .from(deviceRequests)
          .innerJoin(users, eq(users.id, deviceRequests.userId))
          .where(
            and(
              AWAITS_MANAGER,
              usersInScope(actor),
              query.branchId ? eq(users.branchId, query.branchId) : undefined,
              query.courierId ? eq(users.id, query.courierId) : undefined,
            ),
          )
          .orderBy(asc(deviceRequests.askedAt)),
      );
      const ids = requests.map(({ request }) => request.userId);
      const people = new Map(
        (await selectUsers(tx, and(inArray(users.id, ids), usersInScope(actor))))
          .filter((row) => canManage(actor, row))
          .map((row) => [row.user.id, row]),
      );
      const before = await lastPhones(tx, ids);
      return requests.flatMap(({ request: { id, userId, askedAt, userAgent } }) => {
        const person = people.get(userId);
        if (!person) return [];
        return [
          {
            ...{ id, userAgent, courierId: userId, courierName: person.user.fullName },
            branchName: person.branchName ?? "",
            askedAt: askedAt.toISOString(),
            before: before.get(userId) ?? null,
          },
        ];
      });
    });
  }

  decide(actor: Actor, id: string, approve: boolean, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [request] = await elevated(tx, async () => {
        const its = eq(deviceRequests.id, id);
        const asker = tx.select({ id: deviceRequests.userId }).from(deviceRequests).where(its);
        // الحساب قبل الطلب، كما يقفلهما من يعطيه كلمة جديدة في اللحظة نفسها
        await tx.select().from(users).where(inArray(users.id, asker)).for("key share");
        return tx.select().from(deviceRequests).where(its).for("update");
      });
      const [person] = request
        ? await selectUsers(tx, and(eq(users.id, request.userId), usersInScope(actor)))
        : [];
      if (!request || !person) throw notFound("الهاتف");
      if (!canManage(actor, person)) throw forbidden();
      const { tokenHash } = request;
      if (request.decidedAt || tokenHash === null) {
        throw new AppError(409, "decided", "تقرر أمر هذا الهاتف. حدّث الصفحة");
      }
      await elevated(tx, async () => {
        await tx
          .update(deviceRequests)
          .set({ decidedAt: new Date(), decidedBy: actor.id, isApproved: approve })
          .where(eq(deviceRequests.id, id));
        if (approve) await tx.insert(knownDevices).values({ userId: request.userId, tokenHash });
      });
      const { user } = person;
      await writeAudit(tx, meta, {
        actor,
        action: approve ? "user.device_approved" : "user.device_refused",
        entity: { id: user.id, label: user.fullName },
        regionId: user.regionId,
        branchId: user.branchId,
      });
    });
  }

  /** من يسأله المندوب عن هاتفه، وهو لم يدخل بعد */
  own(auth: Auth): Promise<OwnDevice> {
    return this.#db.asSystem(async (tx) => {
      const [own] = await tx
        .select({
          askedAt: deviceRequests.askedAt,
          branchName: branches.name,
          branchPhone: branches.phone,
          managerName: managerOf,
        })
        .from(sessions)
        .innerJoin(deviceRequests, eq(deviceRequests.id, sessions.deviceRequestId))
        .innerJoin(users, eq(users.id, sessions.userId))
        .leftJoin(branches, eq(branches.id, users.branchId))
        .where(eq(sessions.id, auth.sessionId));
      if (!own) throw notFound("الهاتف");
      return { ...own, askedAt: own.askedAt.toISOString() };
    });
  }
}

/** مدير الفرع. أكثر من مدير: أقدمهم */
const managerOf = sql<string | null>`(select manager.full_name
  from ${users} manager join ${roles} role on role.key = manager.role
  where manager.branch_id = ${branches.id} and manager.is_active and manager.scope = 'branch'
    and 'users.write' = any(role.permissions)
  order by manager.created_at limit 1)`;

/** آخر جلسة عملت لكل مندوب، من هاتف وافق عليه مديره أو من قبل أن نسأل */
async function lastPhones(tx: Tx, ids: string[]) {
  const rows = await elevated(tx, () =>
    tx
      .selectDistinctOn([sessions.userId], {
        userId: sessions.userId,
        userAgent: sessions.userAgent,
        lastSeenAt: sessions.lastSeenAt,
      })
      .from(sessions)
      .leftJoin(deviceRequests, eq(deviceRequests.id, sessions.deviceRequestId))
      .where(
        and(
          inArray(sessions.userId, ids),
          or(isNull(sessions.deviceRequestId), eq(deviceRequests.isApproved, true)),
        ),
      )
      .orderBy(sessions.userId, desc(sessions.lastSeenAt)),
  );
  return new Map(
    rows.map(({ userId, userAgent, lastSeenAt }) => [
      userId,
      { userAgent, lastSeenAt: lastSeenAt.toISOString() },
    ]),
  );
}
