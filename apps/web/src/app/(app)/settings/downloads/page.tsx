"use client";

import { EXPORT_STATES, type ExportRecord } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Badge, ListState, LoadMore, Panel, Strip, Table, Toggle } from "@/components/ui";
import { FILE_TONES } from "@/features/downloads/file-action";
import { downloadsQuery } from "@/lib/file-queries";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";

export default function DownloadsPage() {
  const [filters, setFilters] = useFilters("branchId", "notable");
  const query = useInfiniteQuery({ ...downloadsQuery(filters), placeholderData: keepPreviousData });
  const records = query.data?.pages.flatMap(({ items }) => items) ?? [];
  return (
    <Panel>
      <div className="flex flex-wrap gap-2.5 border-b border-line p-4">
        <Strip>
          <Toggle pressed={filters.notable === ""} onChange={() => setFilters({ notable: "" })}>
            الكل
          </Toggle>
          <Toggle
            pressed={filters.notable === "true"}
            onChange={() => setFilters({ notable: "true" })}
          >
            يستحق النظر
          </Toggle>
        </Strip>
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      </div>
      {records.length > 0 && (
        <Table head={["الملف", "من", "الأسطر", "الوقت", "الحالة"]}>
          {records.map((record) => (
            <Download key={record.id} record={record} />
          ))}
        </Table>
      )}
      <ListState query={query} empty={records.length === 0} emptyText="لا تنزيلات هنا." />
      <LoadMore query={query} />
    </Panel>
  );
}

function Download({ record }: { record: ExportRecord }) {
  const { title, filters, format, userName, roleLabel, place, rows, hasPhones, reason } = record;
  return (
    <tr>
      <td className="min-w-52">
        <span className="font-semibold">{title}</span>
        <span className="block text-xs text-muted">
          {format === "pdf" ? "PDF" : "Excel"}، {filters}
        </span>
      </td>
      <td>
        {userName}
        <span className="block text-xs text-muted">
          {roleLabel}، {place}
        </span>
      </td>
      <td className="tabular-nums">{rows === null ? "لم تُحسب" : formatNumber(rows)}</td>
      <td className="whitespace-nowrap">{formatMoment(record.createdAt)}</td>
      <td>
        <Badge tone={FILE_TONES[record.state]}>{EXPORT_STATES[record.state]}</Badge>
        {hasPhones && <span className="block text-xs text-muted">هواتف كاملة: {reason}</span>}
      </td>
    </tr>
  );
}
