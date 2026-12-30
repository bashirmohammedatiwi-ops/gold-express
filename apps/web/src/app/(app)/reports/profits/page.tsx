"use client";

import {
  GOVERNORATES,
  type Governorate,
  PROFIT_DAYS,
  PROFIT_LEVELS,
  PROFIT_PART_CODES,
  PROFIT_PARTS,
  type ProfitPart,
  type ProfitReport,
  type ProfitRow,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { Trail } from "@/components/trail";
import { ListState, Pages, Panel, Toggle, textLink } from "@/components/ui";
import { ProfitLines } from "@/features/money-reports/profit-lines";
import { ReportPage } from "@/features/reports/report-page";
import { Count, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { usePlaceName, useReport } from "@/features/reports/use-report";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { profitsQuery } from "@/lib/report-queries";

const SIZE = 50;
/** ما يُفتح داخل المكان المختار. تغيير المكان يبدأ من أوله */
const INSIDE = { office: "", governorate: "", merchantId: "", noMerchant: "", page: "" };

/** الربح: الفروع أو المحافظات، ثم تجار الفرع، ثم شحنات التاجر. كلها في الرابط */
export default function ProfitsPage() {
  const me = useMe();
  const report = useReport("by", "office", "governorate", "merchantId", "noMerchant", "page");
  const { set } = report;
  // من يرى فرعاً واحداً يبدأ من تجاره
  const filters = {
    ...report.filters,
    branchId: report.filters.branchId || String(me.branchId ?? ""),
  };
  const isPlaced = filters.branchId !== "" || filters.office !== "";
  // من ملف تاجر تُفتح شحناته في كل الفروع معاً
  const isLines = filters.merchantId !== "" || (isPlaced && filters.noMerchant !== "");
  const level = isPlaced
    ? "merchant"
    : filters.by === "governorate" && !filters.governorate
      ? "governorate"
      : "branch";
  const { merchantId, noMerchant, by: _, ...place } = filters;
  const wanted = { ...place, by: level };
  const query = useQuery({
    ...profitsQuery(wanted),
    placeholderData: keepPreviousData,
    enabled: !isLines,
  });
  const { data } = query;
  const hrefOf = (change: Partial<typeof filters>) =>
    `/reports/profits${queryString({ ...filters, page: "", ...change })}`;

  const branchName = usePlaceName(filters);
  const placeName = filters.office ? "الإدارة العامة" : branchName;
  const named = GOVERNORATES[filters.governorate as Governorate];
  const all = filters.by === "governorate" || filters.governorate ? "كل المحافظات" : "كل الفروع";
  const steps: [string, string][] = [];
  if (me.branchId === null && (isPlaced || filters.governorate)) {
    const by = filters.governorate ? "governorate" : filters.by;
    steps.push([all, hrefOf({ ...INSIDE, branchId: "", by })]);
    if (isPlaced && filters.governorate) {
      steps.push([named, hrefOf({ ...INSIDE, branchId: "", governorate: filters.governorate })]);
    }
  }
  if (isLines) steps.push([placeName, hrefOf({ merchantId: "", noMerchant: "" })]);

  return (
    <ReportPage
      name="profits"
      filters={isLines ? { ...place, merchantId, noMerchant } : wanted}
      file={isLines ? "report-profits-lines" : "report-profits"}
      onChange={(change) => set({ ...("branchId" in change ? INSIDE : { page: "" }), ...change })}
      headline={!isLines && data && headlineOf(data)}
      choices={
        !isPlaced &&
        !filters.governorate && (
          <fieldset className="flex gap-2.5">
            <legend className="sr-only">الربح حسب</legend>
            {(["branch", "governorate"] as const).map((by) => (
              <Toggle key={by} pressed={by === level} onChange={() => set({ by, page: "" })}>
                {PROFIT_LEVELS[by]}
              </Toggle>
            ))}
          </fieldset>
        )
      }
      countedBy={`${PROFIT_DAYS}. ${report.period}.`}
    >
      {steps.length > 0 && !isLines && <Trail steps={steps}>{isPlaced ? placeName : named}</Trail>}
      {isLines ? (
        <ProfitLines
          filters={{ ...place, merchantId, noMerchant }}
          trail={steps}
          onPage={(page) => set({ page })}
        />
      ) : (
        <Panel>
          {data && data.items.length > 0 && (
            <ReportTable
              columns={columnsOf(data, level, filters, hrefOf)}
              rows={data.items}
              keyOf={({ id, governorate }) => id ?? governorate ?? "office"}
              total={{ id: null, governorate: null, name: "", ...data.total }}
            />
          )}
          <ListState
            query={query}
            empty={data?.items.length === 0}
            emptyText="لا أجور ولا كلف في هذه الأيام."
          />
          {data && data.count > SIZE && level === "merchant" && (
            <Pages
              page={Number(filters.page) || 1}
              size={SIZE}
              total={data.count}
              onChange={(page) => set({ page: String(page) })}
            />
          )}
        </Panel>
      )}
    </ReportPage>
  );
}

/** الربح، ثم الأجور وأكبر كلفتين. ما بقي في صف المجموع */
function headlineOf({ total }: ProfitReport) {
  const costs = COSTS.filter((part) => total[part] !== 0)
    .toSorted((a, b) => total[b] - total[a])
    .slice(0, 2);
  return {
    value: formatNumber(total.profit),
    label: total.profit < 0 ? "خسارة (د.ع)" : "ربح بعد الكلف (د.ع)",
    figures: (["fees", ...costs] as const).map((part) => ({
      label: PROFIT_PARTS[part].label,
      value: formatNumber(total[part]),
    })),
  };
}
const COSTS = PROFIT_PART_CODES.filter((part) => part !== "fees");

type Filters = Record<
  "from" | "to" | "regionId" | "branchId" | "office" | "governorate" | "merchantId" | "noMerchant",
  string
>;
function columnsOf(
  { total }: ProfitReport,
  level: "branch" | "governorate" | "merchant",
  filters: Filters,
  hrefOf: (change: Partial<Filters & { by: string }>) => string,
): ReportColumn<ProfitRow>[] {
  const isTotal = (row: ProfitRow) => row.name === "";
  /** ما وراء الصف: تجار الفرع، أو فروع المحافظة، أو شحنات التاجر */
  const openedBy = (row: ProfitRow): string | undefined => {
    if (isTotal(row)) return undefined;
    if (level === "merchant") {
      return hrefOf(row.id === null ? { noMerchant: "true" } : { merchantId: String(row.id) });
    }
    if (row.governorate) return hrefOf({ governorate: row.governorate, by: "branch" });
    return hrefOf(row.id === null ? { office: "true" } : { branchId: String(row.id) });
  };
  /** قائمة المصروفات نفسها، بيوم دفعها. ما في محافظة كاملة يُفتح إلى فروعها */
  const expensesOf = (row: ProfitRow): string | undefined => {
    if (level === "governorate" && row.governorate) return openedBy(row);
    if (level === "merchant" && row.id !== null) return undefined;
    const branchId = level === "branch" && row.id !== null ? String(row.id) : filters.branchId;
    const isOffice =
      filters.office !== "" || (!isTotal(row) && level !== "merchant" && row.id === null);
    if (isTotal(row) && (filters.governorate || filters.regionId)) return undefined;
    return `/expenses${queryString({
      from: filters.from,
      to: filters.to,
      by: "paid",
      status: "paid",
      ...(isOffice ? { office: "true" } : { branchId }),
    })}`;
  };
  const amount = (part: ProfitPart): ReportColumn<ProfitRow> => ({
    label: PROFIT_PARTS[part].label,
    cell: (row) =>
      row[part] === 0 ? null : (
        <>
          <Count value={row[part]} href={part === "expenses" ? expensesOf(row) : openedBy(row)} />
          {part === "expenses" && row.transport > 0 && (
            <span className="block text-xs font-normal text-muted">
              منها نقل {formatNumber(row.transport)}
            </span>
          )}
        </>
      ),
  });
  return [
    {
      label: level === "merchant" ? "التاجر" : level === "branch" ? "الفرع" : "المحافظة",
      cell: (row) => (
        <>
          {row.name}
          {level === "branch" && !isTotal(row) && row.tripCost > 0 && (
            <Link
              href={`/reports/transport${queryString({
                ...{ from: filters.from, to: filters.to, by: "branch" },
                branchId: row.id === null ? "" : String(row.id),
              })}`}
              // سطر صغير تحت الاسم، ومكان إصبع حوله
              className={clsx(textLink, "block text-xs font-normal max-md:-mb-2 max-md:py-2.5")}
            >
              كلفة رحلاته {formatNumber(row.tripCost)}
            </Link>
          )}
        </>
      ),
    },
    // الكلفة التي لم تقع في هذه الأيام لا عمود لها
    ...PROFIT_PART_CODES.filter((part) => part === "fees" || total[part] !== 0).map(amount),
    {
      label: "الربح",
      cell: (row) => (
        <b>
          <Count value={row.profit} href={openedBy(row)} isAlert={row.profit < 0} />
        </b>
      ),
    },
  ];
}
