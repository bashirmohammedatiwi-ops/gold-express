/**
 * راجع المفتاح التجريبي، من شحناته التي أعادها بخطوة returning ثم returned.
 * وكشفها يجمع ما رجع إلى المتجر الواحد في اليوم الواحد، ورقمه من أول شحنة فيه.
 */
import {
  API_RETURN_STATES,
  type ApiReturnStatement,
  type ApiReturnStatementPage,
  type ApiReturnStatements,
  type ApiReturnStatementsQuery,
  type ApiReturns,
  type ApiReturnsQuery,
  isoDayOf,
} from "@dahab/shared";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { testShipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { pageOf } from "../../lib/page.ts";
import { ApiProblem } from "./api-problem.ts";
import { statusOf } from "./live-returns.ts";
import type { ApiReturnsReader } from "./return.routes.ts";
import type { TestRow } from "./test-orders.ts";
import { mine } from "./test-shipment-list.ts";
import { assertTestStore } from "./test-stores.ts";

const parcelOf = ({ number, storeId, shipment }: TestRow) => ({
  ...{ number, reference: shipment.reference, order: shipment.order ?? null, store_id: storeId },
  ...{ name: shipment.name, cod_amount: shipment.cod_amount, pieces: shipment.pieces },
});

export class TestReturns implements ApiReturnsReader {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async waiting(member: Member, query: ApiReturnsQuery): Promise<ApiReturns> {
    const rows = await this.#returning(member, query.store_id, false);
    const wanted = query.state === undefined || query.state === "ready" ? rows : [];
    const { items, nextCursor } = pageOf(from(wanted, query), ({ id }) => id, query.limit);
    return {
      // لا فرع بعيد ولا مندوب وراء شحنة تجريبية: ما قيل إنه يعود وصل فرعه
      counts: { on_the_way: 0, ready: rows.length, handing_over: 0 },
      items: items.map((row) => ({
        ...{ ...parcelOf(row), state: "ready", state_text: API_RETURN_STATES.ready.ar },
        ...{ reason_text: null, since: row.shipment.status_changed_at },
      })),
      next: nextCursor,
    };
  }

  async statements(member: Member, query: ApiReturnStatementsQuery): Promise<ApiReturnStatements> {
    const files = [...(await this.#files(member, query.store_id)).values()];
    const list = files.map(toStatement).toSorted((a, b) => b.id - a.id);
    const { items, nextCursor } = pageOf(from(list, query), ({ id }) => id, query.limit);
    return { items, next: nextCursor };
  }

  async statement(member: Member, id: number): Promise<ApiReturnStatementPage> {
    const files = [...(await this.#files(member, undefined)).values()];
    const rows = files.find((file) => toStatement(file).id === id);
    if (!rows) throw new ApiProblem(404, "not_found");
    const sound = { flaw: null, flaw_text: null, note: null };
    return {
      ...toStatement(rows),
      shipments: rows.map((row) => ({ ...parcelOf(row), ...sound })),
    };
  }

  async #files(member: Member, storeId: number | undefined): Promise<Map<string, TestRow[]>> {
    return Map.groupBy(
      await this.#returning(member, storeId, true),
      ({ storeId: store, shipment }) =>
        `${store} ${isoDayOf(new Date(shipment.status_changed_at))}`,
    );
  }

  #returning(member: Member, storeId: number | undefined, isBack: boolean): Promise<TestRow[]> {
    const { shipment } = testShipments;
    return this.#db.asMember(member, async (tx) => {
      if (storeId !== undefined) await assertTestStore(tx, member, storeId);
      return tx
        .select()
        .from(testShipments)
        .where(
          and(
            mine(member),
            storeId === undefined ? undefined : eq(testShipments.storeId, storeId),
            sql`(${shipment} ->> 'is_returning')::boolean`,
            sql`(${shipment} ->> 'status' = 'returned') = ${isBack}`,
          ),
        )
        .orderBy(desc(testShipments.id));
    });
  }
}

const from = <T extends { id: number }>(
  rows: readonly T[],
  { cursor, limit }: { cursor?: number | undefined; limit: number },
): T[] => rows.filter(({ id }) => cursor === undefined || id < cursor).slice(0, limit + 1);

/** الأحدث أولاً، فآخرها أول ما أُنشئ */
const toStatement = (rows: readonly TestRow[]): ApiReturnStatement => {
  const last = rows.at(-1);
  if (!last) throw new Error("a return statement has no shipments");
  const times = rows.map(({ shipment }) => shipment.status_changed_at).sort();
  return {
    ...{ id: last.id, store_id: last.storeId, count: rows.length, ...statusOf(true) },
    ...{ courier_name: "مندوب للتجربة", confirmed_by: "تجربة", objection_until: null },
    at: times.at(-1) ?? last.shipment.status_changed_at,
  };
};
