"use client";

import {
  HANDOVER_KIND_CODES,
  HANDOVER_KINDS,
  HANDOVER_VIEWS,
  type HandoverRow,
  type HandoverView,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { FilterSelect, ListState, LoadMore, OpenLink, Panel, Table, Toggle } from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { handoversQuery } from "@/lib/work-queries";
import { confirmerOf, HandoverBadge } from "./handover-status";

const VIEWS = Object.keys(HANDOVER_VIEWS) as HandoverView[];
const EMPTY: Record<HandoverView, string> = {
  open: "لا كشف مفتوح مع تاجر الآن.",
  done: "لم ينته كشف بعد.",
};

/** ما خرج من يد التاجر إلينا وما عاد إليه، بعدٍّ واحد يؤكده الطرفان */
export function HandoverListPage() {
  const [filters, setFilters] = useFilters("view", "kind", "branchId", "merchantId");
  const view = VIEWS.find((code) => code === filters.view) ?? "open";
  const shown = { ...filters, view };
  const query = useInfiniteQuery({ ...handoversQuery(shown), placeholderData: keepPreviousData });
  const handovers = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page title="العد مع التجار" download={{ name: "handovers", filters: shown }}>
      <div className="flex flex-wrap gap-2.5">
        {VIEWS.map((code) => (
          <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
            {HANDOVER_VIEWS[code]}
          </Toggle>
        ))}
        <FilterSelect
          label="النوع"
          value={filters.kind}
          onChange={(event) => setFilters({ kind: event.target.value })}
        >
          <option value="">الاستلام والراجع</option>
          {HANDOVER_KIND_CODES.map((kind) => (
            <option key={kind} value={kind}>
              {HANDOVER_KINDS[kind]}
            </option>
          ))}
        </FilterSelect>
        <BranchFilter value={filters.branchId} onChange={(id) => setFilters({ branchId: id })} />
      </div>
      <Panel>
        {handovers.length > 0 && <HandoverTable handovers={handovers} />}
        <ListState query={query} empty={handovers.length === 0} emptyText={EMPTY[view]} />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

function HandoverTable({ handovers }: { handovers: HandoverRow[] }) {
  // ما زال كله مفتوحاً: لم يؤكده أحد
  const hasConfirmers = handovers.some(confirmerOf);
  return (
    <Table
      head={[
        ...["التاجر", "النوع", "الشحنات", "المندوب", "الحالة"],
        ...(hasConfirmers ? ["أكده"] : []),
        ...["الوقت", ""],
      ]}
    >
      {handovers.map((handover) => (
        <tr key={handover.id}>
          <td className="font-semibold">
            {handover.merchantName}
            {handover.storeName && (
              <span className="block text-xs font-normal text-muted">{handover.storeName}</span>
            )}
          </td>
          <td className="whitespace-nowrap">{HANDOVER_KINDS[handover.kind]}</td>
          <td className="tabular-nums">{formatNumber(handover.count)}</td>
          <td>{handover.courierName ?? "في الفرع"}</td>
          <td>
            <HandoverBadge handover={handover} />
          </td>
          {hasConfirmers && <td>{confirmerOf(handover)}</td>}
          <td className="whitespace-nowrap">
            {formatMoment(handover.endedAt ?? handover.openedAt)}
          </td>
          <td className="text-end">
            <OpenLink href={`/handovers/${handover.id}`} label={`فتح الكشف ${handover.id}`} />
          </td>
        </tr>
      ))}
    </Table>
  );
}
