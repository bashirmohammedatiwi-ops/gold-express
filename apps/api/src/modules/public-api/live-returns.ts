/** راجع المفتاح الحقيقي: ما يعود الآن وأين هو، وكشوف ما سُلّم */
import {
  API_RETURN_STATE_NAMES,
  API_RETURN_STATES,
  type ApiReturn,
  type ApiReturnState,
  type ApiReturnStatement,
  type ApiReturnStatementPage,
  type ApiReturnStatements,
  type ApiReturnStatementsQuery,
  type ApiReturns,
  type ApiReturnsQuery,
  type HandoverRow,
  objectionEnds,
  RETURN_FLAWS,
  reasonShown,
} from "@dahab/shared";
import { and, desc, eq, inArray, lt, type SQL, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { pageOf } from "../../lib/page.ts";
import { IS_OPEN, shipmentsOfMember } from "../../lib/scope.ts";
import { IS_MISSING } from "../cases/shipment-cases.ts";
import { IS_ON_ITS_WAY_BACK } from "../handovers/handover-items.ts";
import { ownItemsOf } from "../handovers/handover-view.ts";
import type { OwnHandoversService } from "../handovers/own-handovers.service.ts";
import { IS_COMING_BACK } from "../merchant-shipments/own-shipment-view.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { orderOf } from "../webhooks/tell.ts";
import { assertOwnStore } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import type { ApiReturnsReader } from "./return.routes.ts";

/** المفقودة ليست جاهزة، ولو كان آخر مسح لها في مخزن فرعه */
const STATE = sql<ApiReturnState>`case
  when ${IS_ON_ITS_WAY_BACK} then 'handing_over'
  when ${shipments.status} = 'at_warehouse' and ${shipments.direction} = 'return'
    and ${shipments.currentBranchId} = ${shipments.originBranchId}
    and not ${IS_MISSING} then 'ready'
  else 'on_the_way' end`;

const parcelOf = (row: ShipmentRow) => ({
  ...{ number: row.number, reference: row.reference, order: orderOf(row) },
  ...{ store_id: row.storeId, name: row.recipientName },
  ...{ cod_amount: row.codAmount, pieces: row.pieces },
});

export class LiveReturns implements ApiReturnsReader {
  readonly #db: Db;
  readonly #handovers: Pick<OwnHandoversService, "rows">;

  constructor(db: Db, handovers: Pick<OwnHandoversService, "rows">) {
    this.#db = db;
    this.#handovers = handovers;
  }

  waiting(member: Member, query: ApiReturnsQuery): Promise<ApiReturns> {
    const { store_id, state, cursor, limit } = query;
    return this.#db.asMember(member, async (tx) => {
      if (store_id !== undefined) await assertOwnStore(tx, member, store_id);
      const his = and(
        shipmentsOfMember(member),
        store_id === undefined ? undefined : eq(shipments.storeId, store_id),
        IS_OPEN,
        IS_COMING_BACK,
      );
      // من يسأل عن أماكنها يقرأ القضايا والكشوف، ولا يصل إليها التاجر. والشرط يحصرها بشحناته
      return elevated(tx, async () => {
        const page = and(
          his,
          state && sql`${STATE} = ${state}`,
          cursor === undefined ? undefined : lt(shipments.id, cursor),
        );
        const rows = await tx
          .select({ row: shipments, state: STATE })
          .from(shipments)
          .where(page)
          .orderBy(desc(shipments.id))
          .limit(limit + 1);
        const { items, nextCursor } = pageOf(rows, ({ row }) => row.id, limit);
        return { counts: await countsOf(tx, his), items: items.map(toReturn), next: nextCursor };
      });
    });
  }

  async statements(member: Member, query: ApiReturnStatementsQuery): Promise<ApiReturnStatements> {
    const { store_id: storeId, cursor, limit } = query;
    if (storeId !== undefined) {
      await this.#db.asMember(member, (tx) => assertOwnStore(tx, member, storeId));
    }
    const wanted = { kind: "return", cursor, storeId } as const;
    const { items, nextCursor } = await this.#handovers.rows(member, wanted, limit);
    return { items: items.map(toStatement), next: nextCursor };
  }

  async statement(member: Member, id: number): Promise<ApiReturnStatementPage> {
    const { items } = await this.#handovers.rows(member, { kind: "return", id }, 1);
    const [row] = items;
    if (!row) throw new ApiProblem(404, "not_found");
    return this.#db.asMember(member, async (tx) => ({
      ...toStatement(row),
      shipments: await shipmentsIn(tx, id),
    }));
  }
}

async function countsOf(tx: Tx, his: SQL | undefined): Promise<ApiReturns["counts"]> {
  const rows = await tx
    .select({ state: STATE.as("state"), n: sql<number>`count(*)::int` })
    .from(shipments)
    .where(his)
    .groupBy(sql`1`);
  const of = (state: ApiReturnState) => rows.find((row) => row.state === state)?.n ?? 0;
  return Object.fromEntries(
    API_RETURN_STATE_NAMES.map((state) => [state, of(state)]),
  ) as ApiReturns["counts"];
}

const toReturn = ({ row, state }: { row: ShipmentRow; state: ApiReturnState }): ApiReturn => ({
  ...parcelOf(row),
  ...{ state, state_text: API_RETURN_STATES[state].ar },
  reason_text: row.failureReason && reasonShown(row),
  since: row.statusChangedAt.toISOString(),
});

const toStatement = (row: HandoverRow): ApiReturnStatement => ({
  ...{ id: row.id, store_id: row.storeId, count: row.count, courier_name: row.courierName },
  ...statusOf(row.status === "done"),
  ...{ at: row.endedAt ?? row.openedAt, confirmed_by: row.confirmedByName },
  objection_until: objectionOf(row),
});

export const statusOf = (isDone: boolean) =>
  isDone
    ? ({ status: "done", status_text: "سُلّم إليك" } as const)
    : ({ status: "confirming", status_text: "ينتظر تأكيدك" } as const);

/** أُكد باسم كُتب، وما زال لصاحبه أن يعترض */
function objectionOf({ byApp, endedAt }: HandoverRow): string | null {
  if (byApp !== false || endedAt === null) return null;
  const ends = objectionEnds(new Date(endedAt));
  return ends > new Date() ? ends.toISOString() : null;
}

/** الكشف قُرئ بصلاحية صاحبه قبل هذا */
async function shipmentsIn(
  tx: Tx,
  handoverId: number,
): Promise<ApiReturnStatementPage["shipments"]> {
  const items = await ownItemsOf(tx, handoverId);
  const numbers = items.map(({ number }) => number);
  if (numbers.length === 0) return [];
  const rows = await elevated(tx, () =>
    tx.select().from(shipments).where(inArray(shipments.number, numbers)),
  );
  const byNumber = new Map(rows.map((row) => [row.number, row]));
  return items.flatMap(({ number, flaw, note }) => {
    const row = byNumber.get(number);
    return row ? [{ ...parcelOf(row), flaw, flaw_text: flaw && RETURN_FLAWS[flaw], note }] : [];
  });
}
