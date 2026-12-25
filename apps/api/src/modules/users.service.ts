import type {
  Placement,
  TargetPlacement,
  User,
  UserList,
  UserWithPassword,
  userCreateBody,
  userListQuery,
  userUpdateBody,
} from "@dahab/shared";
import {
  canGrant,
  MFA_REQUIRED_ROLES,
  normalizeIraqiMobile,
  ROLE_LABELS,
  requiresMfa,
  SCOPE_LABELS,
  toLatinDigits,
} from "@dahab/shared";
import { and, desc, eq, ilike, inArray, isNull, lt, ne, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../db/client.ts";
import { branches, regions, stations, users } from "../db/schema.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { changes, writeAudit } from "../lib/audit.ts";
import { hashPassword, temporaryPassword } from "../lib/crypto.ts";
import { AppError, forbidden, invalidField, notFound } from "../lib/errors.ts";
import { escapeLike, usersInScope } from "./scope.ts";
import {
  createSecrets,
  deleteRecoveryCodes,
  endSessions,
  readSecrets,
  updateSecrets,
} from "./secrets.ts";
import { clearLoginAttempts, clearMfaAttempts } from "./throttle.ts";

const PAGE = 50;

type UserRow = typeof users.$inferSelect;
interface Joined {
  user: UserRow;
  branchName: string | null;
  branchRegionId: number | null;
  regionName: string | null;
  stationName: string | null;
}

const placementOf = (row: Joined): TargetPlacement => ({
  role: row.user.role,
  scope: row.user.scope,
  regionId: row.user.regionId,
  branchId: row.user.branchId,
  branchRegionId: row.branchRegionId,
});

/** لا أحد يدير حسابه من هنا: يمنع رفع صلاحيته أو إقفال النظام على الإدارة بالخطأ */
const canManage = (actor: Actor, row: Joined) =>
  row.user.id !== actor.id && canGrant(actor, placementOf(row));

const toView = (actor: Actor, row: Joined): User => ({
  id: row.user.id,
  fullName: row.user.fullName,
  phone: row.user.phone,
  role: row.user.role,
  scope: row.user.scope,
  regionId: row.user.regionId,
  regionName: row.regionName,
  branchId: row.user.branchId,
  branchName: row.branchName,
  stationId: row.user.stationId,
  stationName: row.stationName,
  isActive: row.user.isActive,
  mfaEnabled: row.user.mfaEnabledAt !== null,
  mustChangePassword: row.user.mustChangePassword,
  lastLoginAt: row.user.lastLoginAt?.toISOString() ?? null,
  createdAt: row.user.createdAt.toISOString(),
  manageable: canManage(actor, row),
});

const describe = (row: Joined) => ({
  fullName: row.user.fullName,
  phone: row.user.phone,
  role: ROLE_LABELS[row.user.role],
  scope: SCOPE_LABELS[row.user.scope],
  region: row.regionName,
  branch: row.branchName,
  station: row.stationName,
  isActive: row.user.isActive,
});

function selectUsers(tx: Tx, where: SQL | undefined) {
  return tx
    .select({
      user: users,
      branchName: branches.name,
      branchRegionId: branches.regionId,
      regionName: regions.name,
      stationName: stations.name,
    })
    .from(users)
    .leftJoin(branches, eq(branches.id, users.branchId))
    .leftJoin(regions, eq(regions.id, users.regionId))
    .leftJoin(stations, eq(stations.id, users.stationId))
    .where(where);
}

const secondPerson = () =>
  new AppError(
    409,
    "second_person",
    "أنت من نفذ الإجراء الآخر على هذا الحساب، فيجب أن ينفذ هذا شخص غيرك",
  );

export class UsersService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof userListQuery>): Promise<UserList> {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [usersInScope(actor)];
      if (query.q) {
        const digits = toLatinDigits(query.q).replace(/\D/g, "");
        const phone = normalizeIraqiMobile(query.q) ?? digits;
        conditions.push(
          or(
            ilike(users.fullName, `%${escapeLike(query.q)}%`),
            phone ? ilike(users.phone, `%${phone}%`) : undefined,
          ),
        );
      }
      if (query.role) conditions.push(eq(users.role, query.role));
      if (query.branchId) conditions.push(eq(users.branchId, query.branchId));
      if (query.status) conditions.push(eq(users.isActive, query.status === "active"));
      if (query.pending === "mfa") {
        conditions.push(isNull(users.mfaEnabledAt), inArray(users.role, [...MFA_REQUIRED_ROLES]));
      }
      if (query.pending === "first_login") conditions.push(isNull(users.lastLoginAt));
      if (query.cursor) conditions.push(lt(users.id, query.cursor));

      const rows = await selectUsers(tx, and(...conditions))
        .orderBy(desc(users.id))
        .limit(PAGE + 1);
      const page = rows.slice(0, PAGE);
      return {
        items: page.map((row) => toView(actor, row)),
        nextCursor: rows.length > PAGE ? (page.at(-1)?.user.id ?? null) : null,
      };
    });
  }

  create(
    actor: Actor,
    input: z.output<typeof userCreateBody>,
    meta: RequestMeta,
  ): Promise<UserWithPassword> {
    return this.#db.asActor(actor, async (tx) => {
      await this.#assertCanGrant(tx, actor, input);
      const password = temporaryPassword();
      const [created] = await tx.insert(users).values(input).returning({ id: users.id });
      if (!created) throw new Error("insert returned no row");
      await createSecrets(tx, {
        userId: created.id,
        passwordHash: await hashPassword(password),
        passwordIssuedBy: actor.id,
      });
      const row = await this.#load(tx, actor, created.id);
      await writeAudit(tx, meta, {
        ...this.#event(actor, row),
        action: "user.created",
        after: describe(row),
      });
      return { user: toView(actor, row), temporaryPassword: password };
    });
  }

  update(
    actor: Actor,
    id: string,
    input: z.output<typeof userUpdateBody>,
    meta: RequestMeta,
  ): Promise<User> {
    return this.#db.asActor(actor, async (tx) => {
      const before = await this.#lockManageable(tx, actor, id);
      const { placement, ...fields } = input;
      if (placement) await this.#assertCanGrant(tx, actor, placement);
      const values = { ...fields, ...placement };
      if (Object.keys(values).length === 0) return toView(actor, before);
      const leavesAdmin =
        before.user.role === "hq_admin" &&
        (input.isActive === false || (placement !== undefined && placement.role !== "hq_admin"));
      if (leavesAdmin) await this.#assertAnotherAdmin(tx, id);

      await tx.update(users).set(values).where(eq(users.id, id));
      const after = await this.#load(tx, actor, id);
      const diff = changes(describe(before), describe(after));
      if (!diff) return toView(actor, after);

      if (placement || input.isActive === false) await endSessions(tx, id);
      await writeAudit(tx, meta, { ...this.#event(actor, after), action: "user.updated", ...diff });
      const left = before.user.branchId;
      if (left !== null && left !== after.user.branchId) {
        await writeAudit(tx, meta, {
          ...this.#event(actor, before),
          action: "user.moved_out",
        });
      }
      return toView(actor, after);
    });
  }

  resetPassword(actor: Actor, id: string, meta: RequestMeta): Promise<UserWithPassword> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await this.#lockManageable(tx, actor, id);
      const secrets = await readSecrets(tx, id);
      const awaitsMfa = row.user.mfaEnabledAt === null && requiresMfa(row.user.role);
      if (awaitsMfa && secrets?.mfaResetBy === actor.id) throw secondPerson();
      const password = temporaryPassword();
      await updateSecrets(tx, id, {
        passwordHash: await hashPassword(password),
        passwordIssuedBy: actor.id,
      });
      await tx.update(users).set({ mustChangePassword: true }).where(eq(users.id, id));
      await clearLoginAttempts(tx, row.user.phone);
      await endSessions(tx, id, { forget: true });
      await writeAudit(tx, meta, { ...this.#event(actor, row), action: "user.password_reset" });
      return {
        user: toView(actor, await this.#load(tx, actor, id)),
        temporaryPassword: password,
      };
    });
  }

  resetMfa(actor: Actor, id: string, meta: RequestMeta): Promise<User> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await this.#lockManageable(tx, actor, id);
      if (requiresMfa(row.user.role)) {
        // من يصدر كلمة السر ويلغي الخطوتين معاً يستطيع الدخول باسم المحاسب
        if (actor.role !== "hq_admin") {
          throw forbidden("إعادة ضبط الخطوتين لهذا الدور بيد الإدارة العامة");
        }
        const secrets = await readSecrets(tx, id);
        if (row.user.mustChangePassword && secrets?.passwordIssuedBy === actor.id) {
          throw secondPerson();
        }
      }
      await updateSecrets(tx, id, { totpSecret: null, totpLastStep: null, mfaResetBy: actor.id });
      await tx.update(users).set({ mfaEnabledAt: null }).where(eq(users.id, id));
      await deleteRecoveryCodes(tx, id);
      await clearMfaAttempts(tx, id);
      await endSessions(tx, id, { forget: true });
      await writeAudit(tx, meta, { ...this.#event(actor, row), action: "user.mfa_reset" });
      return toView(actor, await this.#load(tx, actor, id));
    });
  }

  async #assertCanGrant(
    tx: Tx,
    actor: Actor,
    target: Placement & { stationId: number | null },
  ): Promise<void> {
    let branchRegionId: number | null = null;
    if (target.branchId !== null) {
      // الفرع خارج النطاق لا يظهر في هذه القراءة أصلاً
      const [branch] = await tx.select().from(branches).where(eq(branches.id, target.branchId));
      if (!branch) throw invalidField("branchId", "الفرع غير موجود");
      branchRegionId = branch.regionId;
    }
    if (target.stationId !== null) {
      const [station] = await tx.select().from(stations).where(eq(stations.id, target.stationId));
      if (station?.branchId !== target.branchId) {
        throw invalidField("stationId", "المحطة ليست من هذا الفرع");
      }
    }
    if (target.regionId !== null) {
      const [region] = await tx.select().from(regions).where(eq(regions.id, target.regionId));
      if (!region?.isActive) throw invalidField("regionId", "الإقليم غير موجود أو متوقف");
    }
    if (!canGrant(actor, { ...target, branchRegionId })) {
      throw forbidden("لا تستطيع منح دور أعلى من صلاحيتك أو نطاق أوسع من نطاقك");
    }
  }

  /** القفل يجعل إيقاف مديرين عامين في اللحظة نفسها بالدور، فيرى الثاني أثر الأول */
  async #assertAnotherAdmin(tx: Tx, leavingId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hq_admins'))`);
    const [other] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.role, "hq_admin"), users.isActive, ne(users.id, leavingId)))
      .limit(1);
    if (!other) {
      throw new AppError(409, "last_admin", "يجب أن يبقى مدير عام واحد فعال على الأقل");
    }
  }

  async #lockManageable(tx: Tx, actor: Actor, id: string): Promise<Joined> {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for("update");
    const row = await this.#load(tx, actor, id);
    if (row.user.id === actor.id) throw forbidden("لا تستطيع تعديل حسابك من هنا");
    if (!canManage(actor, row)) throw forbidden();
    return row;
  }

  async #load(tx: Tx, actor: Actor, id: string): Promise<Joined> {
    const [row] = await selectUsers(tx, and(eq(users.id, id), usersInScope(actor)));
    if (!row) throw notFound("المستخدم");
    return row;
  }

  #event(actor: Actor, row: Joined) {
    return {
      actor,
      entity: { id: row.user.id, label: row.user.fullName },
      regionId: row.user.regionId,
      branchId: row.user.branchId,
    };
  }
}
