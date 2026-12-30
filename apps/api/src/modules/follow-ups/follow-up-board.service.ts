/** لوحة المسؤول: ما ينتظر، ومن يعمل، وهل وفينا بمواعيدنا */
import type { FollowUpBoard } from "@dahab/shared";
import { and, count, desc, eq, gte, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { Db, Tx } from "../../db/client.ts";
import { followUpCalls, followUps, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { IS_DELIVERED, inBranches } from "../../lib/scope.ts";
import { TODAY } from "../../lib/today.ts";
import { checkFollowUpBranch, IS_WAITING } from "./follow-up-queue.service.ts";

/** حان وقتها ولم يأخذها أحد بعد هذه الدقائق */
const UNTAKEN_MINUTES = 30;
const SAVED = ["date", "address"] as const;
const number = (value: SQL) => sql<number>`${value}::int`;

export class FollowUpBoards {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(actor: Actor, branchId: number | undefined): Promise<FollowUpBoard> {
    return this.#db.asActor(actor, async (tx) => {
      await checkFollowUpBranch(tx, actor, branchId);
      const here = and(
        inBranches(actor, followUps.branchId),
        branchId ? eq(followUps.branchId, branchId) : undefined,
      );
      const long = sql`${followUps.nextAt} < now() - make_interval(mins => ${UNTAKEN_MINUTES})`;
      // الأسباب والانتظار والتأخير تصف المجموعة المفتوحة نفسها في لحظة واحدة.
      const open = await tx
        .select({
          kind: followUps.kind,
          count: count(),
          waiting: number(sql`count(*) filter (where ${IS_WAITING})`),
          untaken: number(sql`count(*) filter (where ${IS_WAITING} and ${long})`),
        })
        .from(followUps)
        .where(and(isNull(followUps.closedAt), here))
        .groupBy(followUps.kind)
        .orderBy(desc(count()), followUps.kind);
      const callsHere = and(
        inBranches(actor, followUpCalls.branchId),
        branchId ? eq(followUpCalls.branchId, branchId) : undefined,
      );
      const team = await teamOf(tx, here, callsHere);
      return {
        waiting: open.reduce((sum, row) => sum + row.waiting, 0),
        untaken: open.reduce((sum, row) => sum + row.untaken, 0),
        doneToday: team.reduce((sum, { done }) => sum + done, 0),
        promises: await promisesOf(tx, callsHere),
        kinds: open.map(({ kind, count }) => ({ kind, count })),
        team,
      };
    });
  }
}

/** من سجل اتصالاً اليوم، ومن بيده مهمة الآن، وما أنهاه كل منهم */
async function teamOf(tx: Tx, here: SQL | undefined, callsHere: SQL | undefined) {
  const calls = await tx
    .select({
      id: followUpCalls.actorId,
      name: sql<string>`max(${followUpCalls.actorName})`,
      calls: count(),
    })
    .from(followUpCalls)
    .where(and(gte(followUpCalls.at, TODAY), callsHere))
    .groupBy(followUpCalls.actorId)
    .orderBy(desc(count()));
  const busy = await tx
    .select({ id: followUps.holderId, name: followUps.holderName })
    .from(followUps)
    .where(and(isNull(followUps.closedAt), sql`${followUps.heldUntil} >= now()`, here));
  const closed = await tx
    .select({
      id: followUps.closedBy,
      done: count(),
      saved: number(sql`count(*) filter (where ${inArray(followUps.outcome, SAVED)})`),
    })
    .from(followUps)
    .where(and(gte(followUps.closedAt, TODAY), here))
    .groupBy(followUps.closedBy);
  // الحجزان القديمان لموظف واحد لا يكرران اسمه ولا إنجازه، والمتشابهان بالاسم موظفان.
  const people = new Map(calls.map((row) => [row.id, row]));
  const active = new Set<string>();
  for (const { id, name } of busy) {
    if (!id) continue;
    active.add(id);
    if (!people.has(id)) people.set(id, { id, name: name ?? "", calls: 0 });
  }
  const byPerson = new Map(closed.map((row) => [row.id, row]));
  return [...people.values()].map(({ id, ...person }) => {
    const { done = 0, saved = 0 } = byPerson.get(id) ?? {};
    return { ...person, done, saved, isBusy: active.has(id) };
  });
}

/** موعد ثُبّت مع الزبون ومضى خلال سبعة أيام: هل سُلّمت حتى ذلك اليوم؟ آخر موعد وحده */
async function promisesOf(tx: Tx, callsHere: SQL | undefined) {
  const today = sql`(now() at time zone 'Asia/Baghdad')::date`;
  const last = tx.$with("last_promise").as(
    tx
      .selectDistinctOn([followUpCalls.shipmentId], {
        shipmentId: followUpCalls.shipmentId,
        date: followUpCalls.date,
      })
      .from(followUpCalls)
      .where(
        and(
          sql`${followUpCalls.date} >= ${today} - 7`,
          eq(followUpCalls.party, "customer"),
          callsHere,
        ),
      )
      .orderBy(followUpCalls.shipmentId, desc(followUpCalls.id)),
  );
  const [found] = await tx
    .with(last)
    .select({
      total: count(),
      kept: number(sql`count(*) filter (where ${IS_DELIVERED}
        and (${shipments.statusChangedAt} at time zone 'Asia/Baghdad')::date <= ${last.date})`),
    })
    .from(last)
    .innerJoin(shipments, eq(shipments.id, last.shipmentId))
    .where(sql`${last.date} < ${today}`);
  return found ?? { total: 0, kept: 0 };
}
