/** إدارة الفريق: من يضيف من، ومن يعدل من */
import {
  can,
  canGrant,
  normalizeIraqiMobile,
  type placementSchema,
  SYSTEM_PERMISSION,
  toLatinDigits,
  type User,
  type UserList,
  type UserWithPassword,
  type userCreateBody,
  type userListQuery,
  type userUpdateBody,
} from "@dahab/shared";
import { and, desc, eq, ilike, inArray, isNull, lt, ne, not, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branches, regions, roleScopes, stations, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { hashPassword, temporaryPassword } from "../../lib/crypto.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { employerAt } from "../../lib/parties.ts";
import { holdersOf, mustUseMfa, roleOf } from "../../lib/roles.ts";
import { escapeLike, usersInScope } from "../../lib/scope.ts";
import {
  createSecrets,
  deleteRecoveryCodes,
  endSessions,
  readSecrets,
  updateSecrets,
} from "../auth/secrets.ts";
import { clearLoginAttempts, clearMfaAttempts } from "../auth/throttle.ts";
import { assertHoldsNothing, holdCourier } from "../courier-days/duty.ts";
import { askOnClash, assertPhoneFree } from "../merchant-team/phone-clash.ts";
import { endCoversOfStopped } from "./covers.service.ts";
import { assertNotIssuer, secondPerson } from "./second-person.ts";
import { canManage, describeUser, selectUsers, toView, type UserRecord } from "./user-record.ts";

const asked = (
  actor: Actor,
  { phone, fullName, branchId }: { phone: string; fullName: string; branchId: number | null },
) => ({ phone, fullName, branchId, merchantId: null, askedByName: actor.fullName });

export class UsersService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof userListQuery>, size = PAGE): Promise<UserList> {
    return this.#db.asActor(actor, async (tx) => {
      const conditions: (SQL | undefined)[] = [usersInScope(actor)];
      if (query.coverEligible) {
        if (!can(actor, "users.write") || actor.coverId) throw forbidden();
        // شروط loadPerson قبل حد الصفحة. usersInScope يقيّد المكان، ودور الحمل قد يكون مخصصاً.
        conditions.push(
          ne(users.id, actor.id),
          eq(users.isActive, true),
          not(holdersOf("shipments.carry")),
          can(actor, SYSTEM_PERMISSION) ? undefined : inArray(users.role, [...actor.grants]),
        );
      }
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
      if (query.id) conditions.push(eq(users.id, query.id));
      if (query.role) conditions.push(eq(users.role, query.role));
      if (query.branchId) conditions.push(eq(users.branchId, query.branchId));
      if (query.status) conditions.push(eq(users.isActive, query.status === "active"));
      if (query.pending === "mfa") {
        conditions.push(isNull(users.mfaEnabledAt), mustUseMfa);
      }
      if (query.pending === "first_login") conditions.push(isNull(users.lastLoginAt));
      if (query.cursor) conditions.push(lt(users.id, query.cursor));

      const rows = await selectUsers(tx, and(...conditions))
        .orderBy(desc(users.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => row.user.id, size);
      return { ...page, items: page.items.map((row) => toView(actor, row)) };
    });
  }

  create(
    actor: Actor,
    input: z.output<typeof userCreateBody>,
    meta: RequestMeta,
  ): Promise<UserWithPassword> {
    return askOnClash(this.#db, () =>
      this.#db.asActor(actor, (tx) => this.createIn(tx, actor, input, meta)),
    );
  }

  /** داخل معاملة أكبر منها، كفتح فرع. من يستعملها يلفّ معاملته بـ askOnClash */
  async createIn(
    tx: Tx,
    actor: Actor,
    input: z.output<typeof userCreateBody>,
    meta: RequestMeta,
  ): Promise<UserWithPassword> {
    await this.#assertCanGrant(tx, actor, input);
    await assertPhoneFree(tx, "staff", asked(actor, input));
    const password = temporaryPassword();
    const employerId = await employerAt(tx, input.branchId);
    const created = onlyRow(
      await tx
        .insert(users)
        .values({ ...input, employerId })
        .returning({ id: users.id }),
    );
    await createSecrets(tx, {
      userId: created.id,
      passwordHash: await hashPassword(password),
      passwordIssuedBy: actor.id,
    });
    const row = await this.#load(tx, actor, created.id);
    await writeAudit(tx, meta, {
      ...this.#event(actor, row),
      action: "user.created",
      after: describeUser(row),
    });
    return { user: toView(actor, row), temporaryPassword: password };
  }

  update(
    actor: Actor,
    id: string,
    input: z.output<typeof userUpdateBody>,
    meta: RequestMeta,
  ): Promise<User> {
    const run = async (tx: Tx) => {
      const { placement, ...fields } = input;
      // قفل المندوب قبل سطره، كما في كل عملية تعطيه شحنة
      if (placement || input.isActive === false) await holdCourier(tx, id);
      const before = await this.#lockManageable(tx, actor, id);
      if (placement) {
        await this.#assertCanGrant(tx, actor, placement);
        await this.#assertNoTakeover(tx, actor, before, placement.role);
        const { role, user } = before;
        if (placement.role !== role.key || placement.branchId !== user.branchId) {
          await assertHoldsNothing(tx, id);
        }
      }
      if (input.phone !== undefined && input.phone !== before.user.phone) {
        await assertPhoneFree(tx, "staff", asked(actor, { ...before.user, phone: input.phone }));
      }
      const values = { ...fields, ...placement };
      if (Object.keys(values).length === 0) return toView(actor, before);
      const leavesAdmin =
        can(before.role, SYSTEM_PERMISSION) &&
        (input.isActive === false ||
          (placement !== undefined && placement.role !== before.role.key));
      if (leavesAdmin) await this.#assertAnotherAdmin(tx, id);

      await tx.update(users).set(values).where(eq(users.id, id));
      const after = await this.#load(tx, actor, id);
      const diff = changes(describeUser(before), describeUser(after));
      if (!diff) return toView(actor, after);

      if (placement || input.isActive === false) await endSessions(tx, id);
      if (input.isActive === false) await endCoversOfStopped(tx, actor, id, meta);
      await writeAudit(tx, meta, { ...this.#event(actor, after), action: "user.updated", ...diff });
      const left = before.user.branchId;
      if (left !== null && left !== after.user.branchId) {
        await writeAudit(tx, meta, {
          ...this.#event(actor, before),
          action: "user.moved_out",
        });
      }
      return toView(actor, after);
    };
    return askOnClash(this.#db, () => this.#db.asActor(actor, run));
  }

  resetPassword(actor: Actor, id: string, meta: RequestMeta): Promise<UserWithPassword> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await this.#lockManageable(tx, actor, id);
      const secrets = await readSecrets(tx, id);
      const awaitsMfa = row.user.mfaEnabledAt === null && row.role.requiresMfa;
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
      if (row.role.requiresMfa) {
        // من يصدر كلمة السر ويلغي الخطوتين معاً يستطيع الدخول باسم المحاسب
        if (!can(actor, SYSTEM_PERMISSION)) {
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
    target: z.output<typeof placementSchema>,
  ): Promise<void> {
    const [allowed] = await tx
      .select()
      .from(roleScopes)
      .where(and(eq(roleScopes.role, target.role), eq(roleScopes.scope, target.scope)));
    if (!allowed) throw invalidField("scope", "هذا النطاق لا يناسب الدور");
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

  /**
   * الدور المالي أو الإداري يحميه التحقق بخطوتين، وتغيير الدور لا يكون طريقاً حول ذلك:
   * لا ينزعه إلا من يدير النظام، ولا يعطيه لحسابٍ من أصدر كلمة سره أو ألغى خطوتيه.
   */
  async #assertNoTakeover(tx: Tx, actor: Actor, target: UserRecord, role: string): Promise<void> {
    const { requiresMfa } = await roleOf(tx, { role });
    if (target.role.requiresMfa && !requiresMfa && !can(actor, SYSTEM_PERMISSION)) {
      throw forbidden("نقل صاحب هذا الدور إلى دور آخر بيد الإدارة العامة");
    }
    if (requiresMfa && !target.role.requiresMfa) {
      await assertNotIssuer(tx, actor, target.user.id);
    }
  }

  /** القفل يجعل إيقاف مديرين عامين في اللحظة نفسها بالدور، فيرى الثاني أثر الأول */
  async #assertAnotherAdmin(tx: Tx, leavingId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('hq_admins'))`);
    const [other] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(holdersOf(SYSTEM_PERMISSION), users.isActive, ne(users.id, leavingId)))
      .limit(1);
    if (!other) {
      throw new AppError(409, "last_admin", "يجب أن يبقى مدير عام واحد فعال على الأقل");
    }
  }

  async #lockManageable(tx: Tx, actor: Actor, id: string): Promise<UserRecord> {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for("update");
    const row = await this.#load(tx, actor, id);
    if (row.user.id === actor.id) throw forbidden("لا تستطيع تعديل حسابك من هنا");
    if (!canManage(actor, row)) throw forbidden();
    return row;
  }

  async #load(tx: Tx, actor: Actor, id: string): Promise<UserRecord> {
    const [row] = await selectUsers(tx, and(eq(users.id, id), usersInScope(actor)));
    if (!row) throw notFound("المستخدم");
    return row;
  }

  #event(actor: Actor, row: UserRecord) {
    return {
      actor,
      entity: { id: row.user.id, label: row.user.fullName },
      regionId: row.user.regionId,
      branchId: row.user.branchId,
    };
  }
}
