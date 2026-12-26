/** خط النقد: رصيد كل محطة من الدفتر، ومن يحمل فيها */
import {
  CASH_STOP_CODES,
  CASH_STOPS,
  type CashStop,
  type CashStopCode,
  cashLineQuery,
  cashStopSchema,
} from "@dahab/shared";
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { accounts, users } from "../../db/schema/index.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { Actor } from "../../lib/actor.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { branchNameOf, inBranches, qualified } from "../../lib/scope.ts";

/** ما يظهر من أصحاب كل محطة */
const SHOWN = 10;

const owner = qualified(accounts.userId);
/** أقدم تسليم لم يُعدّ نقده */
const heldSince = sql<Date | null>`(select min(d.at) from merchant_dues d
  where d.courier_id = ${owner} and d.cash_at is null and d.void_at is null)`;
/** أقدم ما خرج باسمه ولم يصل: توريد أرسله، أو دفعة تاجر يحملها */
const sentSince = sql<Date | null>`least(
  (select min(t.sent_at) from cash_transfers t where t.sender_id = ${owner} and t.status = 'sent'),
  (select min(p.out_at) from payouts p where p.carrier_id = ${owner} and p.status = 'out'))`;

const STOPS: Record<CashStopCode, { where: SQL | undefined; since: SQL<Date | null> }> = {
  couriers: { where: eq(accounts.kind, "courier_cash"), since: heldSince },
  branches: {
    // نقد القديم في درج وحده، ويُعرض مع صندوق صاحبه
    where: and(inArray(accounts.kind, ["cash_box", "old_cash"]), isNotNull(accounts.branchId)),
    since: sql`null::timestamptz`,
  },
  on_the_way: { where: eq(accounts.kind, "cash_in_transit"), since: sentSince },
  company: {
    where: and(eq(accounts.kind, "cash_box"), isNull(accounts.branchId)),
    since: sql`null::timestamptz`,
  },
};

const cashLine = (
  db: Db,
  actor: Actor,
  branchId: number | undefined,
  size = SHOWN,
): Promise<CashStop[]> =>
  db.asActor(actor, (tx) =>
    // الحسابات تُقرأ بصلاحية الدفتر، فالنطاق شرط مكتوب هنا
    elevated(tx, async () => {
      const place = and(
        inBranches(actor, users.branchId),
        branchId ? eq(users.branchId, branchId) : undefined,
      );
      const seen = CASH_STOP_CODES.filter(
        (code) => code !== "company" || (actor.scope === "company" && !branchId),
      );
      const stops: CashStop[] = [];
      for (const code of seen) stops.push(await stopOf(tx, code, place, size));
      // مدير الفرع يشهد على إقفال المندوب، فلا يعرف ما عليه قبل العدّ. الإدارة لا تقف أمامه
      const hidesCouriers = actor.scope === "branch" && countsCash(actor);
      return stops.map((stop) =>
        hidesCouriers && stop.code === "couriers" && stop.count > 0 ? withoutAmounts(stop) : stop,
      );
    }),
  );

const withoutAmounts = (stop: CashStop): CashStop => ({
  ...stop,
  amount: null,
  holders: stop.holders.map((holder) => ({ ...holder, amount: null })),
});

async function stopOf(
  tx: Tx,
  code: CashStopCode,
  place: SQL | undefined,
  size: number,
): Promise<CashStop> {
  const { where, since } = STOPS[code];
  const held = and(where, ne(accounts.balance, 0), place);
  const holders = tx
    .select({
      userId: users.id,
      name: users.fullName,
      branchName: branchNameOf(users.branchId).as("branch_name"),
      amount: sql<number>`sum(${accounts.balance})`.mapWith(Number).as("amount"),
      since: since.as("since"),
      // مجموع المحطة كلها، لا ما ظهر منها فقط
      sum: sql<number>`sum(sum(${accounts.balance})) over ()`.mapWith(Number).as("sum"),
      count: sql<number>`count(*) over ()`.mapWith(Number).as("count"),
    })
    .from(accounts)
    .innerJoin(users, eq(users.id, accounts.userId))
    .where(held)
    .groupBy(users.id, accounts.userId)
    .as("holders");
  const rows = await tx
    .select()
    .from(holders)
    .orderBy(sql`${holders.since} asc nulls last`, desc(holders.amount), asc(holders.userId))
    .limit(size);
  return {
    code,
    amount: rows[0]?.sum ?? 0,
    count: rows[0]?.count ?? 0,
    holders: rows.map(({ userId, name, branchName, amount, since }) => ({
      userId,
      name,
      branchName,
      amount,
      since: since === null ? null : new Date(since).toISOString(),
    })),
  };
}

type HolderRow = CashStop["holders"][number] & Pick<CashStop, "code">;
const HOLDERS: Column<HolderRow>[] = [
  { label: "أين", value: ({ code }) => CASH_STOPS[code] },
  { label: "بعهدة", width: 22, value: ({ name }) => name },
  { label: "الفرع", width: 14, value: ({ branchName }) => branchName },
  { label: "المبلغ (د.ع)", kind: "number", value: ({ amount }) => amount, total: true },
  { label: "منذ", kind: "moment", value: ({ since }) => since },
];

export function cashLineRoutes(app: App, exporter: Exporter, db: Db): void {
  app.get(
    "/api/cash-line",
    {
      onRequest: allow("money.read"),
      schema: { querystring: cashLineQuery, response: { 200: z.array(cashStopSchema) } },
    },
    async (request) => cashLine(db, actorOf(request), request.query.branchId),
  );
  exporter.route(app, {
    name: "cash-line",
    permissions: ["money.read"],
    query: cashLineQuery,
    filters: ({ branchId }) => [["الفرع", named("branch", branchId)]],
    read: async (actor, { branchId }, maxRows) => {
      const stops = await cashLine(db, actor, branchId, maxRows);
      const rows = stops.flatMap(({ code, holders }) =>
        holders.map((holder) => ({ code, ...holder })),
      );
      return {
        title: "أين النقد الآن",
        sheets: [sheet("أصحاب النقد", HOLDERS, rows.slice(0, maxRows))],
        complete: stops.every(({ count, holders }) => count === holders.length),
      };
    },
  });
}
