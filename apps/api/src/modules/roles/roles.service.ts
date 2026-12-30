/** إضافة الأدوار وتعديلها. تغيير الدور يسري على أصحابه مع طلبهم التالي */
import { randomBytes } from "node:crypto";
import {
  can,
  canGrantRole,
  PERMISSION_LABELS,
  type Role,
  type roleBody,
  SCOPE_LABELS,
  SCOPES,
  type Scope,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  accounts,
  branchCovers,
  roleScopes,
  roles,
  shipments,
  users,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { COVER_IS_AHEAD } from "../../lib/covers.ts";
import { forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { labelsOf } from "../../lib/roles.ts";
import { usersInScope } from "../../lib/scope.ts";

type RoleInput = z.output<typeof roleBody>;

const list = (labels: string[]) => labels.join("، ");

export class RolesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<Role[]> {
    return this.#db.asActor(actor, (tx) => this.#select(tx, actor));
  }

  create(actor: Actor, input: RoleInput, meta: RequestMeta): Promise<Role> {
    return this.#db.asActor(actor, async (tx) => {
      await this.#assertGrants(tx, input.grants);
      const { scopes, ...fields } = input;
      const key = `role_${randomBytes(6).toString("hex")}`;
      await tx.insert(roles).values({ ...fields, key });
      await tx.insert(roleScopes).values(scopes.map((scope) => ({ role: key, scope })));
      await writeAudit(tx, meta, {
        actor,
        action: "role.created",
        entity: { id: key, label: input.label },
        after: await this.#describe(tx, input),
      });
      return this.#one(tx, actor, key);
    });
  }

  update(actor: Actor, key: string, input: RoleInput, meta: RequestMeta): Promise<Role> {
    return this.#db.asActor(actor, async (tx) => {
      await tx.select({ key: roles.key }).from(roles).where(eq(roles.key, key)).for("update");
      const before = await this.#one(tx, actor, key);
      if (can(before, SYSTEM_PERMISSION)) throw forbidden("دور الإدارة العامة لا يُعدّل");
      await this.#assertGrants(tx, input.grants);
      const diff = changes(await this.#describe(tx, before), await this.#describe(tx, input));
      if (!diff) return before;

      if (can(before, "shipments.carry") && !input.permissions.includes("shipments.carry")) {
        await this.#assertNoneCarries(tx, key);
      }
      if (!can(before, "shipments.carry") && input.permissions.includes("shipments.carry")) {
        await this.#assertNoneCovers(tx, key, "permissions");
      }
      const { scopes, ...fields } = input;
      await tx.update(roles).set(fields).where(eq(roles.key, key));
      await this.#setScopes(tx, key, scopes);
      await writeAudit(tx, meta, {
        actor,
        action: "role.updated",
        entity: { id: key, label: input.label },
        ...diff,
      });
      return this.#one(tx, actor, key);
    });
  }

  /** ما بعهدة المندوب يُقفل وهو مندوب. إذا زال عمله عن دوره لم يستطع أحد إقفاله */
  async #assertNoneCarries(tx: Tx, key: string): Promise<void> {
    const [holder] = await elevated(tx, () =>
      tx
        .select({ fullName: users.fullName })
        .from(users)
        .where(
          and(
            eq(users.role, key),
            sql`(exists (select 1 from ${shipments} where ${shipments.holderUserId} = ${users.id})
              or exists (select 1 from ${accounts} where ${accounts.userId} = ${users.id}
                and ${accounts.kind} = 'courier_cash' and ${accounts.balance} <> 0))`,
          ),
        )
        .limit(1),
    );
    if (holder) {
      throw invalidField("permissions", `${holder.fullName} بعهدته شحنات أو نقد. أنهِ يومه أولاً`);
    }
  }

  /** من يغطي به فرعاً يبقى دوره يصح في فرع، ولا يصير مندوباً عهدته في فرعين */
  async #assertNoneCovers(tx: Tx, key: string, field: string): Promise<void> {
    const [covering] = await tx
      .select({ fullName: users.fullName, endsOn: branchCovers.endsOn })
      .from(branchCovers)
      .innerJoin(users, eq(users.id, branchCovers.userId))
      .where(and(eq(branchCovers.role, key), COVER_IS_AHEAD))
      .limit(1);
    if (covering) {
      const { fullName, endsOn } = covering;
      throw invalidField(field, `${fullName} يغطي فرعاً بهذا الدور حتى ${endsOn}. أنهِ تغطيته أولاً`);
    }
  }

  async #setScopes(tx: Tx, key: string, scopes: Scope[]): Promise<void> {
    const [stuck] = await tx
      .select({ fullName: users.fullName })
      .from(users)
      .where(and(eq(users.role, key), notInArray(users.scope, scopes)))
      .limit(1);
    if (stuck) {
      throw invalidField("scopes", `${stuck.fullName} يحمل هذا الدور بنطاق حذفته. غيّر نطاقه أولاً`);
    }
    if (!scopes.includes("branch")) await this.#assertNoneCovers(tx, key, "scopes");
    await tx
      .delete(roleScopes)
      .where(and(eq(roleScopes.role, key), notInArray(roleScopes.scope, scopes)));
    await tx
      .insert(roleScopes)
      .values(scopes.map((scope) => ({ role: key, scope })))
      .onConflictDoNothing();
  }

  /** من يمنح دور الإدارة العامة يملك النظام كله، فلا يُعطى هذا لدور آخر */
  async #assertGrants(tx: Tx, grants: string[]): Promise<void> {
    if (grants.length === 0) return;
    const rows = await tx.select().from(roles).where(inArray(roles.key, grants));
    if (rows.length !== new Set(grants).size) throw invalidField("grants", "أحد الأدوار غير موجود");
    if (rows.some((role) => can(role, SYSTEM_PERMISSION))) {
      throw invalidField("grants", "دور الإدارة العامة لا يمنحه إلا الإدارة العامة");
    }
  }

  /** ما يظهر في سجل التغييرات، بأسماء يفهمها القارئ */
  async #describe(tx: Tx, role: RoleInput) {
    return {
      label: role.label,
      hint: role.hint,
      scopes: list(SCOPES.filter((s) => role.scopes.includes(s)).map((s) => SCOPE_LABELS[s])),
      permissions: list(role.permissions.map((p) => PERMISSION_LABELS[p]).sort()),
      grants: list(await labelsOf(tx, role.grants)),
      requiresMfa: role.requiresMfa,
    };
  }

  async #one(tx: Tx, actor: Actor, key: string): Promise<Role> {
    const role = (await this.#select(tx, actor)).find((r) => r.key === key);
    if (!role) throw notFound("الدور");
    return role;
  }

  async #select(tx: Tx, actor: Actor): Promise<Role[]> {
    const holders = tx
      .select({ role: users.role, n: sql<number>`count(*)::int`.as("n") })
      .from(users)
      .where(and(users.isActive, usersInScope(actor)))
      .groupBy(users.role)
      .as("holders");
    const rows = await tx
      .select({
        role: roles,
        scopes: sql<
          Scope[]
        >`array(select s.scope from ${roleScopes} s where s.role = ${roles.key})`,
        holders: sql<number>`coalesce(${holders.n}, 0)`,
      })
      .from(roles)
      .leftJoin(holders, eq(holders.role, roles.key))
      .orderBy(asc(roles.createdAt), asc(roles.key));
    return rows.map(({ role, scopes, holders: count }) => ({
      key: role.key,
      label: role.label,
      hint: role.hint,
      scopes: SCOPES.filter((scope) => scopes.includes(scope)),
      permissions: role.permissions,
      grants: role.grants,
      requiresMfa: role.requiresMfa,
      holders: count,
      grantable: can(actor, "users.write") && canGrantRole(actor, role.key),
    }));
  }
}
