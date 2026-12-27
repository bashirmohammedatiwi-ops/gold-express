/** قائمة الورق: كل شحنة مفتوحة في الفرع أو في طريقها إليه، حسب مكانها. يعمل بها الفرع إذا توقف النظام */
import { GOVERNORATES, type ShipmentSummary } from "@dahab/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { areas, shipments } from "../../db/schema/index.ts";
import { type Column, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { Actor } from "../../lib/actor.ts";
import { IS_OPEN, shipmentsInScope } from "../../lib/scope.ts";
import { summaryFor, toSummary } from "./shipment-view.ts";

type OnPaper = ShipmentSummary & { address: string; group: string; holderId: string | null };

const ROAD = "في الطريق إلينا";
const STORE = "في المخزن";
const AT_MERCHANTS = "عند التجار، لم تُستلم";
/** ما في يد الفرع أولاً، ثم مندوب مندوب، ثم ما لم يصل */
const orderOf = (group: string): number =>
  ({ [STORE]: 0, [ROAD]: 2, [AT_MERCHANTS]: 3 })[group] ?? 1;

const COLUMNS: Column<OnPaper>[] = [
  { label: "رقم الشحنة", kind: "code", value: (s) => s.number },
  { label: "رقمها القديم", kind: "code", value: (s) => s.oldNumber, excelOnly: true },
  { label: "التاجر", width: 16, value: (s) => s.merchantName },
  { label: "الزبون", width: 14, value: (s) => s.recipientName },
  { label: "الهاتف", kind: "code", value: (s) => s.recipientPhone },
  {
    label: "العنوان",
    width: 32,
    value: (s) => [GOVERNORATES[s.governorate], s.areaName, s.address].filter(Boolean).join("، "),
  },
  { label: "الاتجاه", width: 8, value: (s) => (s.direction === "return" ? "راجعة" : "للزبون") },
  {
    ...{ label: "المبلغ (د.ع)", kind: "number", total: true },
    value: (s) => s.codAmount ?? UNTIL_COUNTED,
  },
  // يُكتب باليد: سُلّمت أو رجعت، وكم قُبض
  { label: "النتيجة", width: 16, value: () => null },
];

function read(db: Db, actor: Actor, branchId: number, most: number): Promise<OnPaper[]> {
  return db.asActor(actor, async (tx) => {
    // فهرس لكل طريق، فلا تمر القاعدة على شحنات الشركة
    const ids = sql`(select id from shipments where current_branch_id = ${branchId} and ${IS_OPEN}
      union select id from shipments where next_branch_id = ${branchId} and ${IS_OPEN})`;
    const rows = await tx
      .select({
        ...summaryFor(actor),
        ...{ address: shipments.address, holderId: shipments.holderUserId },
        isComing: sql<boolean>`${shipments.status} = 'in_transit'
          and ${shipments.nextBranchId} = ${branchId}`,
        isLeaving: sql<boolean>`${shipments.status} = 'in_transit'
          and ${shipments.nextBranchId} is distinct from ${branchId}`,
      })
      .from(shipments)
      .leftJoin(areas, eq(areas.id, shipments.areaId))
      .where(and(inArray(shipments.id, ids), shipmentsInScope(actor)))
      .orderBy(asc(areas.name), asc(shipments.id))
      .limit(most);
    return rows
      .filter(({ isLeaving }) => !isLeaving)
      .map(({ address, holderId, isComing, isLeaving: _, ...row }) => {
        const summary = toSummary(actor, row);
        return { ...summary, address, holderId, group: isComing ? ROAD : groupOf(summary) };
      });
  });
}

function groupOf({ holderType, holderName }: ShipmentSummary): string {
  if (holderType === "merchant") return AT_MERCHANTS;
  if (holderType === "carrier") return `عند ${holderName}`;
  return holderType === "courier" ? `مع ${holderName ?? "مندوب لم يعد في النظام"}` : STORE;
}

/** مندوبان لهما الاسم نفسه: لكل منهما ورقته */
function papersOf(title: string, list: OnPaper[]) {
  if (orderOf(title) !== 1) return [sheet(title, COLUMNS, list)];
  const papers = [...Map.groupBy(list, ({ holderId }) => holderId).values()];
  return papers.map((one, i) => sheet(i === 0 ? title : `${title} (${i + 1})`, COLUMNS, one));
}

export function paperListExport(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    name: "paper-list",
    kind: "customers",
    hasPhones: true,
    permissions: ["shipments.read"],
    query: z.object({ branchId: z.coerce.number().int().positive() }),
    filters: ({ branchId }) => [["الفرع", named("branch", branchId)]],
    read: async (actor, { branchId }, maxRows) => {
      const rows = await read(db, actor, branchId, maxRows + 1);
      const sheets = [...Map.groupBy(rows, ({ group }) => group)]
        .sort(([a], [b]) => orderOf(a) - orderOf(b) || a.localeCompare(b, "ar"))
        .flatMap(([title, list]) => papersOf(title, list));
      return {
        title: "قائمة الورق",
        sheets: sheets.length > 0 ? sheets : [sheet(STORE, COLUMNS, [])],
        complete: rows.length <= maxRows,
      };
    },
  });
}
