"use client";

import {
  ATTEMPT_SUCCESS_LABEL,
  BRANCH_FILTERS,
  type BranchFilter,
  branchStateLabel,
  can,
  counted,
  isPlainlyWorking,
  type Overview,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Map as MapIcon, Plus } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  ButtonLink,
  ListState,
  OpenLink,
  Pages,
  Panel,
  SearchInput,
  Strip,
  Table,
  Toggle,
} from "@/components/ui";
import { RegionsDialog } from "@/features/branches/regions-dialog";
import { AttemptSuccess } from "@/features/home/delivery-figures";
import { useFilters, useListSearch } from "@/lib/filters";
import { amountText, formatNumber } from "@/lib/format";
import { branchBoardQuery, overviewQuery, useMe } from "@/lib/queries";

const SHOW: Record<BranchFilter, string> = {
  all: "الكل",
  unclosed: "لم ينتهِ يومها",
  late: "فيها متأخر",
  headless: "بلا مدير",
  stopped: "مغلقة",
};
const PAGE_SIZE = 20;

export default function BranchesPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("regionId", "show", "page", "q");
  const search = useListSearch(filters.q, (q) => setFilters({ q }));
  const [managesRegions, setManagesRegions] = useState(false);
  const overview = useQuery(overviewQuery());
  const page = Number(filters.page) || 1;
  const query = useQuery({
    ...branchBoardQuery({
      regionId: filters.regionId,
      show: filters.show,
      q: search.settled,
      page,
      size: PAGE_SIZE,
    }),
    placeholderData: keepPreviousData,
  });
  const { data } = query;
  const show = filters.show || "all";

  return (
    <Page
      title="الفروع"
      description={data && `${counted(data.counts.all, "branch")}، مرتبة حسب الحاجة للتدخل`}
      download={{
        name: "branches",
        filters: { regionId: filters.regionId, show: filters.show, q: search.settled },
      }}
      actions={
        can(me, "branches.write") && (
          <>
            <Button variant="secondary" onClick={() => setManagesRegions(true)}>
              <MapIcon aria-hidden className="size-4" />
              الأقاليم
            </Button>
            <ButtonLink variant="gold" href="/branches/new">
              <Plus aria-hidden className="size-4" />
              فرع جديد
            </ButtonLink>
          </>
        )
      }
    >
      {(overview.data?.regions.length ?? 0) > 1 && (
        <ul className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
          {overview.data?.regions.map((region) => (
            <RegionCard
              key={region.id}
              region={region}
              selected={filters.regionId === String(region.id)}
              onSelect={(selected) =>
                setFilters({ regionId: selected ? String(region.id) : "", page: "" })
              }
            />
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2.5">
        <SearchInput
          label="اسم الفرع أو رمزه"
          value={search.text}
          onChange={(text) => {
            search.setText(text);
            if (filters.page) setFilters({ page: "" });
          }}
        />
        {/* من لا يرى نقد الفروع لا يعرف ما أُقفل، فلا يُعرض له صفر */}
        <Strip>
          {BRANCH_FILTERS.filter(
            (key) => key !== "unclosed" || show === key || (data?.counts.unclosed ?? 0) > 0,
          ).map((key) => (
            <Toggle
              key={key}
              pressed={show === key}
              onChange={() => setFilters({ show: key === "all" ? "" : key, page: "" })}
            >
              {SHOW[key]} {data && formatNumber(data.counts[key])}
            </Toggle>
          ))}
        </Strip>
      </div>
      <Panel>
        {data && data.total > 0 && (
          <>
            <Table
              head={[
                "الفرع",
                "المدير",
                "الموظفون",
                ATTEMPT_SUCCESS_LABEL,
                "متأخرة",
                "المقبوض اليوم (د.ع)",
                "",
              ]}
            >
              {data.items.map((b) => (
                <tr key={b.id}>
                  <td className="whitespace-nowrap">
                    <span className="font-semibold">{b.name}</span>
                    <span className="ms-2 text-muted">{b.code}</span>
                    <span className="block text-xs text-muted">{b.regionName ?? "بلا إقليم"}</span>
                  </td>
                  <td>{b.managerName ?? <Badge tone="warn">بلا مدير</Badge>}</td>
                  <td className="tabular-nums">{formatNumber(b.staffCount)}</td>
                  <td>
                    {isPlainlyWorking(b) ? (
                      <AttemptSuccess period={b} />
                    ) : (
                      <Badge tone={b.isActive ? "brand" : "bad"}>{branchStateLabel(b)}</Badge>
                    )}
                  </td>
                  <td className={clsx("font-semibold tabular-nums", b.late > 0 && "text-bad")}>
                    {formatNumber(b.late)}
                  </td>
                  <td className="tabular-nums">{amountText(b.collected)}</td>
                  <td className="text-end">
                    <OpenLink href={`/branches/${b.id}`} label={`فتح ${b.name}`} />
                  </td>
                </tr>
              ))}
            </Table>
            <Pages
              page={page}
              size={PAGE_SIZE}
              total={data.total}
              onChange={(next) => setFilters({ page: String(next) })}
            />
          </>
        )}
        <ListState query={query} empty={data?.total === 0} emptyText="لا يوجد فرع بهذا البحث." />
      </Panel>
      {managesRegions && <RegionsDialog onClose={() => setManagesRegions(false)} />}
    </Page>
  );
}

function RegionCard({
  region,
  selected,
  onSelect,
}: {
  region: Overview["regions"][number];
  selected: boolean;
  onSelect: (selected: boolean) => void;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(!selected)}
        className={clsx(
          "flex h-full w-full flex-col gap-3 rounded-panel border p-4 text-start max-sm:gap-1.5 max-sm:px-3 max-sm:py-2.5",
          selected ? "border-brand bg-brand-tint" : "border-line bg-panel hover:bg-sand",
        )}
      >
        <span className="flex w-full items-center justify-between gap-2">
          <span className="font-display text-base font-bold max-sm:text-sm">{region.name}</span>
          <span className="max-sm:hidden">
            <Badge>الفروع: {formatNumber(region.branchCount)}</Badge>
          </span>
        </span>
        <AttemptSuccess period={region} />
      </button>
    </li>
  );
}
