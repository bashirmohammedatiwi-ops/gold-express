"use client";

import type { FilterValues } from "@dahab/shared";
import { STATUS_LABELS, type StagesRow, type Status } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, textLink } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import { Count, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { formatNumber } from "@/lib/format";
import { stagesReportQuery } from "@/lib/report-queries";

const OPEN = [
  ["fresh", "new"],
  ["pickedUp", "picked_up"],
  ["atWarehouse", "at_warehouse"],
  ["inTransit", "in_transit"],
  ["outForDelivery", "out_for_delivery"],
] as const satisfies [keyof StagesRow, Status][];

/** صف كل الفروع بلا رقم فرع */
type Row = Omit<StagesRow, "id"> & { id: number | null };

export default function StagesReportPage() {
  const { filters, set, period } = useReport();
  const query = useQuery({ ...stagesReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;

  /** الفرع وحده، أو المكان المختار كله */
  const at = ({ id }: Row): FilterValues =>
    id !== null
      ? { atBranchId: String(id) }
      : filters.branchId
        ? { atBranchId: filters.branchId }
        : { regionId: filters.regionId };
  const days = { movedFrom: filters.from, movedTo: filters.to };
  const count = (value: number, row: Row, wanted: FilterValues, isAlert = false) => (
    <Count value={value} href={listHref({ ...at(row), ...wanted })} isAlert={isAlert} />
  );
  const columns: ReportColumn<Row>[] = [
    {
      label: "الفرع",
      cell: ({ id, name, regionName }) => (
        <>
          <Link href={`/branches/${id}`} className={textLink}>
            {name}
          </Link>
          {regionName && <span className="block text-xs font-normal text-muted">{regionName}</span>}
        </>
      ),
    },
    ...OPEN.map(([key, status]) => ({
      label: STATUS_LABELS[status],
      cell: (row: Row) => count(row[key], row, { status }),
    })),
    { label: "متأخرة", cell: (row) => count(row.late, row, { late: "true" }, true) },
    {
      label: "سُلّمت",
      cell: (row) =>
        count(row.delivered, row, { deliveredFrom: filters.from, deliveredTo: filters.to }),
    },
    {
      label: STATUS_LABELS.returned,
      cell: (row) => count(row.returned, row, { status: "returned", ...days }),
    },
  ];
  const total: Row | undefined = data && { id: null, name: "", regionName: null, ...data.total };
  const open = total && OPEN.reduce((sum, [key]) => sum + total[key], 0);
  return (
    <ReportPage
      name="stages"
      filters={filters}
      onChange={set}
      headline={
        total && {
          value: formatNumber(open ?? 0),
          label: "شحنة لم تنته بعد",
          figures: [
            {
              label: "متأخرة",
              value: formatNumber(total.late),
              href: listHref({ ...at(total), late: "true" }),
              isAlert: total.late > 0,
            },
            { label: "سُلّمت", value: formatNumber(total.delivered) },
            { label: STATUS_LABELS.returned, value: formatNumber(total.returned) },
          ],
        }
      }
      countedBy={`المراحل حال الشحنات الآن في الفرع الذي هي فيه. و«سُلّمت» و«أُعيدت للتاجر» بيوم حدوثهما، ${period}.`}
    >
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={columns}
            rows={data.items}
            keyOf={({ id }) => id ?? 0}
            total={total}
          />
        )}
        <ListState query={query} empty={data?.items.length === 0} emptyText="لا فروع هنا." />
      </Panel>
    </ReportPage>
  );
}
