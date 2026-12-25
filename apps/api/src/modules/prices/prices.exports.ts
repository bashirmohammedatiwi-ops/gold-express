/** ملفات الأسعار: قائمة واحدة، وقياس أداء الفروع */
import { GOVERNORATES, type Price, priceListQuery, type Shares } from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import { notFound } from "../../lib/errors.ts";
import { zoneName } from "../areas/areas.service.ts";
import type { PricesService } from "./prices.service.ts";

const EVERY_BRANCH = "كل الفروع";

const PRICES: Column<Price>[] = [
  { label: "المحافظة", value: (p) => GOVERNORATES[p.governorate] },
  { label: "الموقع", value: (p) => zoneName(p.isCenter) },
  { label: "من فرع", value: (p) => p.originBranchName ?? EVERY_BRANCH },
  { label: "الأجرة (د.ع)", kind: "number", width: 14, value: (p) => p.fee ?? "ينتهي السعر" },
  { label: "يبدأ من", kind: "moment", value: (p) => p.effectiveFrom },
];

const SHARES: Column<Shares>[] = [
  { label: "الفرع", value: (s) => s.branchName ?? EVERY_BRANCH },
  { label: "الموقع", value: (s) => zoneName(s.isCenter) },
  {
    label: "يُحسب لفرع التوصيل (د.ع)",
    kind: "number",
    width: 22,
    value: (s) => s.destinationShare,
  },
  { label: "يبدأ من", kind: "moment", value: (s) => s.effectiveFrom },
];

export function priceExports(app: App, exporter: Exporter, prices: PricesService): void {
  exporter.route(app, {
    name: "prices",
    permissions: ["prices.read"],
    query: priceListQuery,
    read: async (actor, query) => {
      const rows = await prices.listPrices(actor, query);
      const title =
        query.priceListId === undefined
          ? "السعر العام"
          : (await prices.listPriceLists(actor)).find(({ id }) => id === query.priceListId)?.name;
      if (title === undefined) throw notFound("قائمة الأسعار");
      return { title, sheets: [sheet("الأسعار", PRICES, rows)] };
    },
  });
  exporter.route(app, {
    name: "fee-shares",
    permissions: ["prices.read"],
    query: z.object({}),
    read: async (actor) => ({
      title: "قياس أداء الفروع",
      sheets: [sheet("قياس الأداء", SHARES, await prices.listShares(actor))],
    }),
  });
}
