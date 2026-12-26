/** صاحب الحساب ومن ينوب عنه يضيفون موظفيهم ويغيّرون عملهم ويوقفونهم */
import {
  AUDIT_ACTIONS,
  JOBS,
  jobsToGive,
  mayManage,
  memberCan,
  needsFreshCode,
  POWER_LABELS,
  type Team,
  type teamAddBody,
  type teamChangeBody,
  type teamLogQuery,
} from "@dahab/shared";
import { and, desc, eq, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { auditLog, merchantMemberStores, merchantMembers } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { assertRoom, type Planned, planFor, putStores } from "./member-plan.ts";
import { endMemberSessions, storesSeenBy } from "./member-sessions.ts";
import { askOnClash, assertPhoneFree } from "./phone-clash.ts";
import type { PhoneCodes } from "./phone-codes.ts";
import { inviteEnd } from "./places.ts";
import { isShownTo, membershipOf, readTeam, type TeamRow, toTeamMember } from "./team-view.ts";

const NOT_YOURS = "هذا الموظف يديره صاحب الحساب";

export class TeamService {
  readonly #db: Db;
  readonly #codes: PhoneCodes;
  readonly #events: Pick<Events, "member">;

  constructor(db: Db, codes: PhoneCodes, events: Pick<Events, "member">) {
    this.#db = db;
    this.#codes = codes;
    this.#events = events;
  }

  read(member: Member): Promise<Team> {
    return this.#db.asMember(member, async (tx) => ({
      members: (await readTeam(tx, member.merchantId))
        .filter((found) => isShownTo(member, found))
        .map((found) => toTeamMember(member, found)),
      jobs: [...jobsToGive(member)],
      stores: await storesSeenBy(tx, member),
    }));
  }

  async askForCode(member: Member, meta: RequestMeta): Promise<void> {
    await this.#codes.reserve(member.phone, "owner_action", meta.ip);
    await this.#codes.send(member.phone, "owner_action");
  }

  async add(member: Member, input: z.output<typeof teamAddBody>, meta: RequestMeta) {
    const { fullName, phone, code, ...work } = input;
    await this.#checkCode(member, code);
    return askOnClash(this.#db, () =>
      this.#change(member, async (tx) => {
        const plan = await planFor(tx, member, work, null);
        await this.#assertFresh(tx, member, null, plan, code);
        await assertRoom(tx, member.merchantId);
        await assertPhoneFree(tx, "merchant", asked(member, { phone, fullName }));
        const { storeIds, ...values } = plan;
        const { id } = onlyRow(
          await tx
            .insert(merchantMembers)
            .values({
              ...values,
              powers: [...plan.powers],
              merchantId: member.merchantId,
              fullName,
              phone,
              inviteEndsAt: inviteEnd(),
            })
            .returning({ id: merchantMembers.id }),
        );
        await putStores(tx, member.merchantId, id, storeIds);
        const added = await find(tx, member, id);
        await log(tx, meta, member, added, "team.added", { after: describe(added) });
        return { id };
      }),
    );
  }

  async change(
    member: Member,
    id: number,
    input: z.output<typeof teamChangeBody>,
    meta: RequestMeta,
  ): Promise<void> {
    const { fullName, code, ...work } = input;
    await this.#checkCode(member, code);
    await this.#change(member, async (tx) => {
      const before = await findManaged(tx, member, id);
      const plan = await planFor(tx, member, work, before);
      await this.#assertFresh(tx, member, before, plan, code);
      const { storeIds, ...values } = plan;
      await tx
        .update(merchantMembers)
        .set({ ...values, powers: [...plan.powers], fullName })
        .where(eq(merchantMembers.id, id));
      await tx.delete(merchantMemberStores).where(eq(merchantMemberStores.memberId, id));
      await putStores(tx, member.merchantId, id, storeIds);
      const after = await find(tx, member, id);
      const diff = changes(describe(before), describe(after));
      if (diff) await log(tx, meta, member, after, "team.changed", diff);
      await this.#events.member(tx, id);
    });
  }

  /** فوري: تنتهي جلساته في كل أجهزته، ودعوته إذا لم يقبلها */
  stop(member: Member, id: number, meta: RequestMeta): Promise<void> {
    return this.#change(member, async (tx) => {
      const target = await findManaged(tx, member, id);
      if (target.row.stoppedAt) return;
      await tx
        .update(merchantMembers)
        .set({ stoppedAt: new Date(), stopReason: "team", stoppedBy: member.id })
        .where(eq(merchantMembers.id, id));
      await endMemberSessions(tx, id);
      await log(tx, meta, member, target, "team.stopped");
      await this.#events.member(tx, id);
    });
  }

  /** يعيده من أوقفه أو صاحب الحساب. ومن أوقفناه نحن أو توقف لطول غيابه يعيده صاحب الحساب وحده */
  resume(member: Member, id: number, meta: RequestMeta): Promise<void> {
    const run = async (tx: Tx) => {
      const target = await findManaged(tx, member, id);
      const { stoppedAt, stoppedBy, joinedAt } = target.row;
      if (!stoppedAt) return;
      if (stoppedBy !== member.id && !memberCan(member, "account.own")) throw forbidden(NOT_YOURS);
      await assertRoom(tx, member.merchantId);
      // قد يكون صار موظفاً عندنا وهو موقوف
      await assertPhoneFree(tx, "merchant", asked(member, target.row));
      await tx
        .update(merchantMembers)
        .set({
          stoppedAt: null,
          stopReason: null,
          stoppedBy: null,
          // يبدأ عدّ الغياب من جديد
          lastSeenAt: joinedAt ? new Date() : null,
          inviteEndsAt: joinedAt ? null : inviteEnd(),
        })
        .where(eq(merchantMembers.id, id));
      await log(tx, meta, member, target, "team.resumed");
    };
    return askOnClash(this.#db, () => this.#change(member, run));
  }

  inviteAgain(member: Member, id: number, meta: RequestMeta): Promise<void> {
    return this.#change(member, async (tx) => {
      const target = await findManaged(tx, member, id);
      if (target.row.joinedAt || target.row.stoppedAt) {
        throw new AppError(409, "not_invited", "هذا الموظف لا تنتظره دعوة");
      }
      await tx
        .update(merchantMembers)
        .set({ inviteEndsAt: inviteEnd() })
        .where(eq(merchantMembers.id, id));
      await log(tx, meta, member, target, "team.invited_again");
    });
  }

  log(member: Member, { cursor, memberId }: z.output<typeof teamLogQuery>, size = PAGE) {
    return this.#db.asMember(member, async (tx) => {
      const rows = await tx
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.merchantId, member.merchantId),
            cursor ? lt(auditLog.id, cursor) : undefined,
            memberId ? eq(auditLog.memberId, memberId) : undefined,
          ),
        )
        .orderBy(desc(auditLog.id))
        .limit(size + 1);
      const page = pageOf(rows, (row) => row.id, size);
      return {
        ...page,
        items: page.items.map(({ id, at, actorName, action, entityLabel }) => ({
          ...{ id, at: at.toISOString(), actorName, action, entityLabel },
          title: AUDIT_ACTIONS[action],
        })),
      };
    });
  }

  /** تغييرات الفريق الواحد بالدور، فلا يتجاوز اثنان العدد معاً ولا يعدّل أحد ما قرأه غيره */
  #change<T>(member: Member, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#db.asMember(member, async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('merchant_team'), ${member.merchantId})`,
      );
      return run(tx);
    });
  }

  async #checkCode(member: Member, code: string | undefined): Promise<void> {
    if (code !== undefined) await this.#codes.assertRight(member.phone, "owner_action", code);
  }

  async #assertFresh(
    tx: Tx,
    member: Member,
    before: TeamRow | null,
    plan: Planned,
    code: string | undefined,
  ): Promise<void> {
    if (!needsFreshCode(before?.row ?? null, plan)) return;
    if (code === undefined) {
      throw new AppError(409, "code_needed", "هذا التغيير يحتاج رمزاً يصل هاتفك الآن");
    }
    await this.#codes.spend(tx, member.phone, "owner_action", code);
  }
}

const asked = (member: Member, { phone, fullName }: { phone: string; fullName: string }) => ({
  phone,
  fullName,
  merchantId: member.merchantId,
  branchId: member.branchId,
  askedByName: member.fullName,
});

async function find(tx: Tx, member: Member, id: number): Promise<TeamRow> {
  const found = (await readTeam(tx, member.merchantId)).find(({ row }) => row.id === id);
  if (!found || !isShownTo(member, found)) throw notFound("الموظف");
  return found;
}

async function findManaged(tx: Tx, member: Member, id: number): Promise<TeamRow> {
  const target = await find(tx, member, id);
  if (id === member.id) throw forbidden("لا تغيّر عملك أنت");
  if (!mayManage(member, membershipOf(target))) throw forbidden(NOT_YOURS);
  return target;
}

const describe = ({ row, stores }: TeamRow) => ({
  fullName: row.fullName,
  phone: row.phone,
  job: JOBS[row.job].label,
  powers: row.powers.map((power) => POWER_LABELS[power]).join("، "),
  stores: row.allStores ? "كل المتاجر" : stores.map(({ name }) => name).join("، "),
  onlyOwn: row.onlyOwn,
  discountPerShipment: row.discountPerShipment,
  discountPerDay: row.discountPerDay,
});

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  { row }: TeamRow,
  action: "team.added" | "team.changed" | "team.stopped" | "team.resumed" | "team.invited_again",
  what: Partial<Pick<Parameters<typeof writeAudit>[2], "before" | "after">> = {},
) =>
  writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: member.branchId,
    action,
    entity: { id: row.id, label: row.fullName },
    ...what,
  });
