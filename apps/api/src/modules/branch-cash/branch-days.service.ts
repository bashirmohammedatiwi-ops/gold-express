/**
 * إقفال يوم الفرع: لا يبقى مندوب مفتوح إلا بقضية، وكل صندوق جُرد بعد آخر حركة فيه.
 * اليوم المقفل لا يُفتح، وما يحدث بعده يدخل في اليوم التالي.
 */
import {
  type BranchDay,
  type BranchDayNow,
  type branchDayBody,
  type branchDayListQuery,
  can,
  type DaySums,
  type DeskRow,
} from "@dahab/shared";
import { and, desc, eq, gt, inArray, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  accounts,
  boxChecks,
  branchClosings,
  cases,
  cashTransfers,
  ledgerEntries,
  ledgerLines,
  users,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import { lockBoxes } from "../../lib/ledger.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { deskOf } from "../cash/desk.ts";
import { branchName } from "../organization/branches.service.ts";
import { countersOf, LAST_ENTRY } from "./box-checks.service.ts";
import { workingDay } from "./working-day.ts";

type ClosingRow = typeof branchClosings.$inferSelect;

/** حال الفرع الآن، ومعه ما يلزم لكتابة الإقفال */
interface State {
  last: ClosingRow | undefined;
  couriers: BranchDayNow["couriers"];
  boxes: (BranchDayNow["boxes"][number] & { accountId: number; lastEntryId: number })[];
}

export class BranchDaysService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  now(actor: Actor, branchId: number): Promise<BranchDayNow> {
    return this.#db.asActor(actor, async (tx) => {
      await branchName(tx, branchId);
      const day = workingDay();
      const state = await stateOf(tx, branchId);
      const isClosed = state.last?.day === day;
      return {
        day,
        closedAt: isClosed ? (state.last?.closedAt.toISOString() ?? null) : null,
        couriers: state.couriers,
        boxes: state.boxes.map(({ ownerId, ownerName, state: box, counted }) => ({
          ownerId,
          ownerName,
          state: box,
          counted,
        })),
        canClose: !isClosed && blockerOf(state) === null && mayClose(actor, state),
      };
    });
  }

  list(actor: Actor, query: z.output<typeof branchDayListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const found = await tx
        .select({ row: branchClosings, branchName: branchNameOf(branchClosings.branchId) })
        .from(branchClosings)
        .where(
          and(
            inBranches(actor, branchClosings.branchId),
            query.branchId ? eq(branchClosings.branchId, query.branchId) : undefined,
            query.cursor ? lt(branchClosings.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(branchClosings.id))
        .limit(size + 1);
      const page = pageOf(found, ({ row }) => row.id, size);
      return { ...page, items: page.items.map(toDay) };
    });
  }

  close(
    actor: Actor,
    { branchId, note }: z.output<typeof branchDayBody>,
    meta: RequestMeta,
  ): Promise<BranchDay> {
    return this.#db.asActor(actor, async (tx) => {
      const name = await branchName(tx, branchId);
      // تنتظر كل حركة على صناديق الفرع حتى يُكتب الإقفال، فلا تقع بين يومين
      const locked = await lockBoxes(tx, eq(accounts.branchId, branchId));
      const state = await stateOf(tx, branchId);
      const day = workingDay();
      if (state.last?.day === day) throw new AppError(409, "day_closed", "انتهى هذا اليوم");
      const blocker = blockerOf(state);
      if (blocker) throw new AppError(409, "not_ready", blocker);
      if (!mayClose(actor, state)) throw forbidden("ينهي اليوم غير من جرد الصندوق");
      const balance = locked.reduce((sum, box) => sum + box.balance, 0);
      const absent = state.couriers.length;
      const row = await elevated(tx, async () => {
        const values = {
          branchId,
          day,
          closedBy: actor.id,
          closedByName: actor.fullName,
          lastEntryId: Math.max(
            state.last?.lastEntryId ?? 0,
            ...state.boxes.map(({ lastEntryId }) => lastEntryId),
          ),
          sums: await sumsSince(
            tx,
            state.last,
            locked.map(({ id }) => id),
            balance,
          ),
          absent,
          note,
        };
        return onlyRow(await tx.insert(branchClosings).values(values).returning());
      });
      await writeAudit(tx, meta, {
        actor,
        action: "cash.day_closed",
        entity: { id: row.id, label: name },
        branchId,
        after: { day, amount: balance, note },
      });
      return toDay({ row, branchName: name });
    });
  }
}

async function stateOf(tx: Tx, branchId: number): Promise<State> {
  const [last] = await tx
    .select()
    .from(branchClosings)
    .where(eq(branchClosings.branchId, branchId))
    .orderBy(desc(branchClosings.id))
    .limit(1);
  const unsettled = (await deskOf(tx, branchId)).filter(({ state }) => state !== "closed");
  return {
    last,
    couriers: await withAbsence(tx, unsettled),
    boxes: await boxesOf(tx, branchId, last?.lastEntryId ?? 0),
  };
}

async function withAbsence(tx: Tx, rows: DeskRow[]): Promise<State["couriers"]> {
  if (rows.length === 0) return [];
  const absences = await tx
    .select({ id: cases.id, courierId: cases.heldById })
    .from(cases)
    .where(
      and(
        eq(cases.kind, "courier_absent"),
        isNull(cases.closedAt),
        inArray(
          cases.heldById,
          rows.map(({ courierId }) => courierId),
        ),
      ),
    );
  const byCourier = new Map(absences.map(({ courierId, id }) => [courierId, id]));
  return rows.map(({ courierId, courierName, state }) => ({
    courierId,
    courierName,
    state,
    absentCaseId: byCourier.get(courierId) ?? null,
  }));
}

/** صناديق فيها نقد أو تحركت منذ آخر إقفال. الجرد صالح ما دام آخر قيد فيها قبله */
const boxesOf = (tx: Tx, branchId: number, since: number): Promise<State["boxes"]> =>
  elevated(tx, async () => {
    const rows = await tx
      .select({
        accountId: accounts.id,
        ownerId: users.id,
        ownerName: users.fullName,
        balance: accounts.balance,
        lastEntryId: LAST_ENTRY,
      })
      .from(accounts)
      .innerJoin(users, eq(users.id, accounts.userId))
      .where(and(eq(accounts.kind, "cash_box"), eq(accounts.branchId, branchId)));
    const used = rows.filter(({ balance, lastEntryId }) => balance !== 0 || lastEntryId > since);
    if (used.length === 0) return [];
    const checks = await tx
      .selectDistinctOn([boxChecks.ownerId], {
        id: boxChecks.id,
        ownerId: boxChecks.ownerId,
        closedAt: boxChecks.closedAt,
        lastEntryId: boxChecks.lastEntryId,
        counted: boxChecks.counted,
      })
      .from(boxChecks)
      .where(
        and(
          eq(boxChecks.branchId, branchId),
          inArray(
            boxChecks.ownerId,
            used.map(({ ownerId }) => ownerId),
          ),
          isNull(boxChecks.undoneAt),
        ),
      )
      .orderBy(boxChecks.ownerId, desc(boxChecks.id));
    const byOwner = new Map(checks.map((check) => [check.ownerId, check]));
    const counters = await countersOf(
      tx,
      checks.filter((check) => check.closedAt === null).map((check) => check.id),
    );
    return used.map(({ balance: _, ...box }) => {
      const check = byOwner.get(box.ownerId);
      if (check && check.closedAt === null) {
        const isOwn = counters.get(check.id) === box.ownerId;
        return { ...box, state: isOwn ? "difference" : "witness", counted: null };
      }
      const isFresh = check?.lastEntryId === box.lastEntryId;
      return isFresh
        ? { ...box, state: "checked", counted: check.counted }
        : { ...box, state: "waiting", counted: null };
    });
  });

function blockerOf({ couriers, boxes }: State): string | null {
  const courier = couriers.find(({ absentCaseId }) => absentCaseId === null);
  if (courier) return `${courier.courierName} لم ينتهِ يومه. استلم نقده أو سجّل انقطاعه`;
  const box = boxes.find(({ state }) => state !== "checked");
  return box ? `صندوق ${box.ownerName} ينتظر الجرد` : null;
}

const mayClose = (actor: Actor, { boxes }: State): boolean =>
  can(actor, "cash.approve") && boxes.every(({ ownerId }) => ownerId !== actor.id);

type MoveKind = Exclude<keyof DaySums, "opening" | "other" | "closing">;

/** إلى أي خانة تذهب حركة الصندوق. ما لا خانة له فروقات وتسويات */
const PLACE = sql<MoveKind | null>`case
  when ${ledgerEntries.kind} = 'courier_closing' then 'couriers'
  when ${ledgerEntries.kind} in ('payout', 'payout_out', 'payout_back') then 'payouts'
  when ${ledgerEntries.kind} = 'expense' then 'expenses'
  when ${ledgerEntries.kind} = 'transfer_sent' and ${cashTransfers.kind} = 'remit' then 'sent'
  when ${ledgerEntries.kind} = 'transfer_received' and ${cashTransfers.kind} = 'fund' then 'funded'
end`;

async function sumsSince(
  tx: Tx,
  last: ClosingRow | undefined,
  accountIds: number[],
  closing: number,
): Promise<DaySums> {
  const opening = last?.sums.closing ?? 0;
  const sums = { couriers: 0, funded: 0, payouts: 0, expenses: 0, sent: 0 };
  const rows =
    accountIds.length === 0
      ? []
      : await tx
          .select({
            place: PLACE,
            sum: sql<number>`sum(${ledgerLines.amount})`.mapWith(Number),
          })
          .from(ledgerLines)
          .innerJoin(
            ledgerEntries,
            and(eq(ledgerEntries.id, ledgerLines.entryId), eq(ledgerEntries.at, ledgerLines.at)),
          )
          .leftJoin(cashTransfers, eq(cashTransfers.id, ledgerEntries.documentId))
          .where(
            and(
              inArray(ledgerLines.accountId, accountIds),
              gt(ledgerLines.entryId, last?.lastEntryId ?? 0),
            ),
          )
          .groupBy(PLACE);
  for (const { place, sum } of rows) if (place) sums[place] = sum;
  const known = Object.values(sums).reduce((total, sum) => total + sum, 0);
  return { opening, ...sums, other: closing - opening - known, closing };
}

const toDay = ({ row, branchName: name }: { row: ClosingRow; branchName: string }): BranchDay => ({
  id: row.id,
  branchId: row.branchId,
  branchName: name,
  day: row.day,
  closedAt: row.closedAt.toISOString(),
  closedByName: row.closedByName,
  sums: row.sums,
  absent: row.absent,
  note: row.note,
});
