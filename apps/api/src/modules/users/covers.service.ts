/**
 * التغطية المؤقتة: من يعطيها، ولمن، وكيف تنتهي قبل موعدها.
 * لا يعطي أحد بها أكثر مما يعطيه لموظف في ذلك الفرع، ولا يغيّر بها عمل من لا يديره.
 */
import {
  type Cover,
  type CoverList,
  can,
  canGrant,
  type coverBody,
  type coverListQuery,
  isoDayOf,
} from "@dahab/shared";
import { and, desc, eq, gte, inArray, isNull, lt, lte, or, type SQL } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { branchCovers, branches, roleScopes, roles, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { COVER_IS_AHEAD } from "../../lib/covers.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { inBranches, usersInScope } from "../../lib/scope.ts";
import { holdCourier } from "../courier-days/duty.ts";
import { type CoverRecord, inState, mayEnd, selectCovers, viewCovers } from "./cover-record.ts";
import { assertNotIssuer } from "./second-person.ts";
import { canManage, selectUsers, type UserRecord } from "./user-record.ts";

type CoverInput = z.output<typeof coverBody>;

export class CoversService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof coverListQuery>, size = PAGE): Promise<CoverList> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await selectCovers(
        tx,
        and(
          coversInScope(actor),
          query.userId ? eq(branchCovers.userId, query.userId) : undefined,
          query.branchId ? eq(branchCovers.branchId, query.branchId) : undefined,
          query.state && inState(query.state),
          query.cursor ? lt(branchCovers.id, query.cursor) : undefined,
        ),
        size + 1,
      );
      const page = pageOf(rows, ({ cover }) => cover.id, size);
      return { ...page, items: await viewCovers(tx, actor, page.items) };
    });
  }

  give(actor: Actor, input: CoverInput, meta: RequestMeta): Promise<Cover[]> {
    return this.#db.asActor(actor, async (tx) => {
      if (actor.coverId) throw forbidden("من يغطي فرعاً لا يعطي تغطية لغيره");
      if (input.startsOn < isoDayOf(new Date())) {
        throw invalidField("startsOn", "أول يوم اليوم أو بعده");
      }
      // مرتان في اللحظة نفسها للشخص نفسه بالدور، فلا تتداخل اثنتان
      await holdCourier(tx, input.userId);
      const person = await loadPerson(tx, actor, input.userId);
      const role = await loadRole(tx, person, input.role);
      if (role.requiresMfa && !person.role.requiresMfa) {
        await assertNotIssuer(tx, actor, person.user.id);
      }
      const given: number[] = [];
      for (const branch of await checkedBranches(tx, actor, person, input)) {
        const branchId = branch.id;
        const [row] = await tx
          .insert(branchCovers)
          .values({
            userId: person.user.id,
            role: input.role,
            branchId,
            startsOn: input.startsOn,
            endsOn: input.endsOn,
            reason: input.reason,
            givenBy: actor.id,
            givenByName: actor.fullName,
          })
          .returning({ id: branchCovers.id });
        if (!row) throw new Error("the cover was not written");
        given.push(row.id);
        await writeAudit(tx, meta, {
          actor,
          action: "user.cover_given",
          entity: { id: person.user.id, label: person.user.fullName },
          branchId,
          after: {
            role: role.label,
            branch: branch.name,
            startsOn: input.startsOn,
            endsOn: input.endsOn,
            reason: input.reason,
          },
        });
      }
      const rows = await selectCovers(tx, inArray(branchCovers.id, given), given.length);
      return viewCovers(tx, actor, rows.toReversed());
    });
  }

  /** تسري مع طلبه التالي: أي كتابة بدأت قبلها تكتمل، وما بعدها يُرفض */
  end(actor: Actor, id: number, reason: string, meta: RequestMeta): Promise<Cover> {
    return this.#db.asActor(actor, async (tx) => {
      const seen = await loadCover(tx, actor, id);
      if (!mayEnd(actor, seen)) throw forbidden();
      await holdCourier(tx, seen.user.id);
      const ended = await endCovers(tx, actor, reason, eq(branchCovers.id, id));
      if (ended.length === 0) throw new AppError(409, "cover_ended", "هذه التغطية انتهت من قبل");
      await logEnded(tx, actor, meta, seen, reason);
      const [cover] = await viewCovers(tx, actor, [await loadCover(tx, actor, id)]);
      if (!cover) throw notFound("التغطية");
      return cover;
    });
  }
}

/** ما في فروعه، وما لموظفيه في فرع غيرها */
const coversInScope = (actor: Actor) =>
  actor.scope === "company"
    ? undefined
    : or(inBranches(actor, branchCovers.branchId), usersInScope(actor));

async function loadCover(tx: Tx, actor: Actor, id: number): Promise<CoverRecord> {
  const [row] = await selectCovers(tx, and(eq(branchCovers.id, id), coversInScope(actor)), 1);
  if (!row) throw notFound("التغطية");
  return row;
}

async function loadPerson(tx: Tx, actor: Actor, id: string): Promise<UserRecord> {
  if (id === actor.id) throw forbidden("لا تعطي نفسك تغطية. يعطيها لك من فوقك");
  const [person] = await selectUsers(tx, and(eq(users.id, id), usersInScope(actor)));
  if (!person) throw notFound("المستخدم");
  if (!canManage(actor, person)) throw forbidden();
  if (!person.user.isActive) throw invalidField("userId", "هذا الموظف متوقف");
  if (can(person.role, "shipments.carry")) {
    throw invalidField("userId", "المندوب لا يغطي: ما بعهدته يُسلَّم في فرعه. انقله إلى الفرع الآخر");
  }
  return person;
}

async function loadRole(tx: Tx, person: UserRecord, key: string) {
  const [role] = await tx
    .select({ role: roles })
    .from(roles)
    .innerJoin(roleScopes, and(eq(roleScopes.role, roles.key), eq(roleScopes.scope, "branch")))
    .where(eq(roles.key, key));
  if (!role) throw invalidField("role", "هذا الدور لا يعمل في فرع");
  if (can(role.role, "shipments.carry")) {
    throw invalidField(
      "role",
      `${person.user.fullName} لا يغطي مندوباً: ما بعهدته يُسلَّم في فرع واحد`,
    );
  }
  return role.role;
}

/** الفرع خارج نطاق من يعطي لا يظهر في هذه القراءة أصلاً */
async function checkedBranches(
  tx: Tx,
  actor: Actor,
  { user }: UserRecord,
  { branchIds, role, startsOn, endsOn }: CoverInput,
) {
  const ids = [...new Set(branchIds)];
  const rows = await tx
    .select({
      id: branches.id,
      name: branches.name,
      regionId: branches.regionId,
      isActive: branches.isActive,
    })
    .from(branches)
    .where(inArray(branches.id, ids));
  const byId = new Map(rows.map((b) => [b.id, b]));
  // نتحقق من النطاق قبل قراءة أي تداخل ونحفظ ترتيب الاختيار للسجل والنتيجة.
  const selected = ids.map((id) => {
    const branch = byId.get(id);
    if (!branch?.isActive) throw invalidField("branchIds", "الفرع غير موجود أو مغلق");
    if (
      !canGrant(actor, {
        scope: "branch",
        regionId: null,
        branchId: id,
        role,
        branchRegionId: branch.regionId,
      })
    ) {
      throw forbidden("لا تستطيع منح دور أعلى من صلاحيتك أو نطاق أوسع من نطاقك");
    }
    if (user.branchId === id && user.role === role)
      throw invalidField("branchIds", `${user.fullName} يعمل في ${branch.name} بهذا الدور نفسه`);
    return branch;
  });
  const overlaps = await tx
    .select({ branchId: branchCovers.branchId, endsOn: branchCovers.endsOn })
    .from(branchCovers)
    .where(
      and(
        eq(branchCovers.userId, user.id),
        inArray(branchCovers.branchId, ids),
        isNull(branchCovers.endedAt),
        lte(branchCovers.startsOn, endsOn),
        gte(branchCovers.endsOn, startsOn),
      ),
    )
    .orderBy(desc(branchCovers.endsOn));
  for (const branch of selected) {
    const other = overlaps.find((o) => o.branchId === branch.id);
    if (other)
      throw new AppError(
        409,
        "cover_overlaps",
        `${user.fullName} يغطي ${branch.name} في هذه الأيام. أنهِ تلك أولاً أو ابدأ بعدها`,
        { startsOn: `له تغطية حتى ${other.endsOn}` },
      );
  }
  return selected;
}

/** ينهي ما يعمل منها الآن وما لم يبدأ. ما انتهى وحده يبقى كما هو */
const endCovers = (tx: Tx, actor: Actor, reason: string, which: SQL) =>
  tx
    .update(branchCovers)
    .set({
      endedAt: new Date(),
      endedBy: actor.id,
      endedByName: actor.fullName,
      endReason: reason,
    })
    .where(and(which, COVER_IS_AHEAD))
    .returning({ id: branchCovers.id });

/** من أُوقف حسابه تنتهي كل تغطياته معه، ولو أُعيد بعد ساعة. يُنادى بعد قفله */
export async function endCoversOfStopped(
  tx: Tx,
  actor: Actor,
  userId: string,
  meta: RequestMeta,
): Promise<void> {
  const reason = "أُوقف حسابه";
  const ended = await endCovers(tx, actor, reason, eq(branchCovers.userId, userId));
  if (ended.length === 0) return;
  const ids = ended.map(({ id }) => id);
  const rows = await selectCovers(tx, inArray(branchCovers.id, ids), ids.length);
  for (const row of rows) await logEnded(tx, actor, meta, row, reason);
}

const logEnded = (
  tx: Tx,
  actor: Actor,
  meta: RequestMeta,
  { cover, user, roleLabel, branchName }: CoverRecord,
  reason: string,
) =>
  writeAudit(tx, meta, {
    actor,
    action: "user.cover_ended",
    entity: { id: user.id, label: user.fullName },
    branchId: cover.branchId,
    after: { role: roleLabel, branch: branchName, reason },
  });
