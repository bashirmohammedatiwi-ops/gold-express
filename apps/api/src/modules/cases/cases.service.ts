/** القضايا كلها في قائمة واحدة. الفقدان يُفتح ببلاغ، ويُغلق وحده إذا ظهرت الشحنة أو أُعلن فقدانها */
import {
  type Case,
  type caseListQuery,
  INITIAL_WORK_RULES,
  shipmentValue,
  type WorkRules,
} from "@dahab/shared";
import { and, desc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { cases, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { ShipmentHappening } from "../../lib/events.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { decisionsFor } from "./cash-decisions.ts";

/** مفقودة الآن والبحث عنها جارٍ */
export const IS_MISSING = sql<boolean>`exists (select 1 from ${cases}
  where ${cases.shipmentId} = ${shipments.id} and ${cases.kind} = 'missing'
    and ${cases.closedAt} is null)`;

export class CasesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor, query: z.output<typeof caseListQuery>, size = PAGE) {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({ row: cases, number: shipments.number, branchName: branchNameOf(cases.branchId) })
        .from(cases)
        .leftJoin(shipments, eq(shipments.id, cases.shipmentId))
        .where(
          and(
            inBranches(actor, cases.branchId),
            query.kind ? eq(cases.kind, query.kind) : undefined,
            query.branchId ? eq(cases.branchId, query.branchId) : undefined,
            query.open === undefined
              ? undefined
              : query.open
                ? isNull(cases.closedAt)
                : isNotNull(cases.closedAt),
            query.cursor ? lt(cases.id, query.cursor) : undefined,
          ),
        )
        .orderBy(desc(cases.id))
        .limit(size + 1);
      const page = pageOf(rows, ({ row }) => row.id, size);
      const rules = await rulesOf(
        tx,
        page.items.map(({ row }) => row.branchId),
      );
      return {
        ...page,
        items: page.items.map(
          ({ row, number, branchName }): Case => ({
            id: row.id,
            kind: row.kind,
            number,
            closingId: row.closingId,
            transferId: row.transferId,
            boxCheckId: row.boxCheckId,
            branchName,
            heldByName: row.heldByName,
            value: hidesValue(actor, row) ? null : row.value,
            note: row.note,
            openedByName: row.openedByName,
            openedAt: row.openedAt.toISOString(),
            closedAt: row.closedAt?.toISOString() ?? null,
            outcome: row.outcome,
            decisionNote: row.decisionNote,
            decisions: decisionsFor(actor, row, rules.get(row.branchId) ?? INITIAL_WORK_RULES),
          }),
        ),
      };
    });
  }
}

/** نقد المنقطع قد يُعدّ إذا رجع، فلا يعرفه قبلها من يعدّه أو يشهد عليه */
const hidesValue = (actor: Actor, { kind, closedAt }: typeof cases.$inferSelect): boolean =>
  kind === "courier_absent" && closedAt === null && countsCash(actor);

async function rulesOf(
  tx: Tx,
  branchIds: (number | null)[],
): Promise<Map<number | null, WorkRules>> {
  const rules = new Map<number | null, WorkRules>();
  for (const id of new Set(branchIds)) rules.set(id, (await workplaceOf(tx, id)).rules);
  return rules;
}

/** ظهرت الشحنة أو أُعلن فقدانها. لا أثر له إذا لم تكن لها قضية */
export const closeMissing = (tx: Tx, shipmentId: number, outcome: "found" | "lost") =>
  tx.execute(sql`select close_missing_case(${shipmentId}::bigint, ${outcome})`);

export async function followCases(tx: Tx, happening: ShipmentHappening): Promise<void> {
  const { type, after } = happening;
  switch (type) {
    case "report_missing":
      return openMissing(tx, happening);
    // أمسكها أحد بيده أمام الماسح، أو استلمها صاحبها
    case "warehouse_in":
    case "back_to_warehouse":
    case "load_transfer":
    case "arrive":
    case "go_out":
    case "hand_over":
    case "keep":
    case "deliver":
    case "force_deliver":
    case "return_to_merchant":
      await closeMissing(tx, after.id, "found");
      return;
    case "declare_lost":
      await closeMissing(tx, after.id, "lost");
      return;
    default:
      return;
  }
}

async function openMissing(tx: Tx, { actor, after, note }: ShipmentHappening): Promise<void> {
  const [open] = await tx
    .select({ id: cases.id })
    .from(cases)
    .where(and(eq(cases.shipmentId, after.id), eq(cases.kind, "missing"), isNull(cases.closedAt)));
  if (open) throw new AppError(409, "already_reported", "لها قضية فقدان مفتوحة");
  await tx.insert(cases).values({
    kind: "missing",
    shipmentId: after.id,
    branchId: actor.branchId ?? after.nextBranchId ?? after.currentBranchId,
    heldById: after.holderUserId,
    heldByName: after.holderName ?? "مخزن الفرع",
    value: shipmentValue(after),
    note: note ?? "",
    openedBy: actor.id,
    openedByName: actor.fullName,
  });
}
