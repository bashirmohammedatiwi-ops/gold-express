"use client";

import { type Manifest, STILL_WITH_HIM } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  FilterDate,
  ListState,
  LoadMore,
  OpenLink,
  Panel,
  SearchInput,
  Table,
  Toggle,
} from "@/components/ui";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatMoment, formatNumber, namedDay } from "@/lib/format";
import { manifestsQuery } from "@/lib/work-queries";

/** سجل خروج المندوبين: كل قائمة خرجوا بها، كم سُلّم منها وكم رجع وكم بقي معهم */
export function ManifestList() {
  const [filters, setFilters] = useFilters("q", "day", "branchId", "courierId");
  const search = useSearchText(filters.q);
  // biome-ignore lint/correctness/useExhaustiveDependencies: يتبع ما كُتب وحده، والبقية لا تعيد البحث
  useEffect(() => {
    if (search.settled !== filters.q) setFilters({ q: search.settled });
  }, [search.settled]);
  const query = useInfiniteQuery({ ...manifestsQuery(filters), placeholderData: keepPreviousData });
  const manifests = query.data?.pages.flatMap((page) => page.items) ?? [];
  const courier = filters.courierId ? manifests[0]?.courierName : undefined;
  const isNarrowed = Boolean(filters.q || filters.day || filters.courierId);
  return (
    <Page
      title={courier ? `خروج ${courier}` : "منفيست التوصيل"}
      download={{ name: "manifests", filters }}
    >
      <div className="flex flex-wrap gap-2.5">
        <SearchInput
          label="رقم الكشف أو أي شحنة فيه"
          value={search.text}
          onChange={search.setText}
        />
        <FilterDate
          label="اليوم"
          value={filters.day}
          onChange={(event) => setFilters({ day: event.target.value })}
        />
        <BranchFilter value={filters.branchId} onChange={(id) => setFilters({ branchId: id })} />
        {filters.courierId && (
          <Toggle pressed onChange={() => setFilters({ courierId: "" })}>
            {courier ?? "هذا المندوب"} وحده
          </Toggle>
        )}
      </div>
      <Panel>
        {manifests.length > 0 && <ManifestTable manifests={manifests} />}
        <ListState
          query={query}
          empty={manifests.length === 0}
          emptyText={isNarrowed ? "لا كشف بهذا الاختيار." : "لم يخرج مندوب بقائمة بعد."}
        />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

const ManifestTable = ({ manifests }: { manifests: Manifest[] }) => (
  <Table head={["الكشف", "خرج", "الشحنات", "سُلّمت", "رجعت", STILL_WITH_HIM, ""]}>
    {manifests.map((manifest) => (
      <tr key={manifest.id}>
        <td>
          <b className="font-semibold">{manifest.courierName}</b>
          <span className="block text-xs text-muted tabular-nums">كشف {manifest.id}</span>
        </td>
        <td className="whitespace-nowrap">
          {manifest.leftAt ? (
            formatMoment(manifest.leftAt)
          ) : (
            <>
              {namedDay(manifest.day)}
              <span className="block text-xs text-muted">لم يوافق عليه بعد</span>
            </>
          )}
        </td>
        <td className="tabular-nums">{formatNumber(manifest.count)}</td>
        <td className="tabular-nums">{formatNumber(manifest.delivered)}</td>
        <td className="tabular-nums">
          {formatNumber(manifest.returned)}
          {manifest.gone > 0 && (
            <span className="block text-xs text-muted">
              و{formatNumber(manifest.gone)} نُقلت أو فُقدت
            </span>
          )}
        </td>
        <td className="font-semibold tabular-nums">{formatNumber(manifest.left)}</td>
        <td className="text-end">
          <OpenLink href={`/manifests/${manifest.id}`} label={`فتح الكشف ${manifest.id}`} />
        </td>
      </tr>
    ))}
  </Table>
);
