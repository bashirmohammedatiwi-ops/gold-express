/** كشف المندوب: كل يوم وعمولته، من أقدم شهر فتحه إلى اليوم */
import { formatDate, type OwnPastDay, ownDaysQuery } from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import { ownDaysSince } from "./own-account.ts";

const differenceOf = ({ closings }: OwnPastDay): number =>
  closings.reduce((total, { difference }) => total + difference, 0);
const DAYS: Column<OwnPastDay>[] = [
  { label: "اليوم", value: (d) => formatDate(d.day) },
  { label: "سلّم", kind: "number", value: (d) => d.delivered, total: true },
  { label: "عمولته (د.ع)", kind: "number", value: (d) => d.commission, total: true },
  { label: "أجر استلامه (د.ع)", kind: "number", value: (d) => d.pickupPay, total: true },
  {
    label: "سلّم للمحاسب (د.ع)",
    kind: "number",
    value: (d) => d.closings.reduce((total, { counted }) => total + counted, 0),
    total: true,
  },
  { label: "الفرق (د.ع)", kind: "number", value: differenceOf, total: true },
];

export function courierAccountExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    name: "my-days",
    permissions: ["shipments.carry"],
    query: ownDaysQuery,
    filters: () => [],
    read: async (actor, { cursor }) => ({
      title: `كشف ${actor.fullName}`,
      sheets: [
        sheet("الأيام", DAYS, await db.asActor(actor, (tx) => ownDaysSince(tx, actor, cursor))),
      ],
      complete: true,
    }),
  });
}
