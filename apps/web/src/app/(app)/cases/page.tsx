"use client";

import { CASE_KIND_LABELS, CASE_OUTCOMES, type Case } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  FilterSelect,
  ListState,
  LoadMore,
  Panel,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { CaseDecisions } from "@/features/cases/case-decisions";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { casesQuery } from "@/lib/work-queries";

/** المفتوحة هي الأصل، والمغلقة عند الطلب. من يستطيع القرار يجده في السطر نفسه */
export default function CasesPage() {
  const [filters, setFilters] = useFilters("branchId", "kind", "show");
  const isClosed = filters.show === "closed";
  const shown = { branchId: filters.branchId, kind: filters.kind, open: String(!isClosed) };
  const query = useInfiniteQuery({ ...casesQuery(shown), placeholderData: keepPreviousData });
  const cases = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      title="القضايا"
      description="شحنات مفقودة، وفروقات نقد، ومندوبون انقطعوا"
      download={{ name: "cases", filters: shown }}
    >
      <div className="flex flex-wrap gap-2.5">
        <Toggle pressed={!isClosed} onChange={() => setFilters({ show: "" })}>
          مفتوحة
        </Toggle>
        <Toggle pressed={isClosed} onChange={() => setFilters({ show: "closed" })}>
          أُغلقت
        </Toggle>
        <FilterSelect
          label="النوع"
          value={filters.kind}
          onChange={(event) => setFilters({ kind: event.target.value })}
        >
          <option value="">كل الأنواع</option>
          <LabelOptions labels={CASE_KIND_LABELS} />
        </FilterSelect>
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      </div>
      <Panel>
        {cases.length > 0 && (
          <Table head={["القضية", "الفرع", "باسم", "القيمة (د.ع)", "ما كُتب عنها", "فُتحت", ""]}>
            {cases.map((item) => (
              <CaseRow key={item.id} item={item} />
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={cases.length === 0}
          emptyText={isClosed ? "لا توجد قضايا مغلقة." : "لا توجد قضايا مفتوحة."}
        />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

function CaseRow({ item }: { item: Case }) {
  return (
    <tr>
      <td>
        <span className="font-semibold whitespace-nowrap">{CASE_KIND_LABELS[item.kind]}</span>
        <span className="block text-xs text-muted">رقم {item.id}</span>
        {item.number && (
          <Link href={`/shipments/${item.number}`} className={textLink}>
            <bdi dir="ltr">{item.number}</bdi>
          </Link>
        )}
        {item.transferId !== null && (
          <Link href={`/remit/${item.transferId}`} className={textLink}>
            النقل {item.transferId}
          </Link>
        )}
      </td>
      <td className="whitespace-nowrap">{item.branchName ?? "الإدارة العامة"}</td>
      <td>{item.heldByName}</td>
      <td className="tabular-nums">{formatNumber(item.value)}</td>
      <td className="min-w-48">{item.note}</td>
      <td className="whitespace-nowrap">
        {formatMoment(item.openedAt)}
        <span className="block text-xs text-muted">{item.openedByName}</span>
      </td>
      <td>
        <CaseState item={item} />
      </td>
    </tr>
  );
}

function CaseState({ item }: { item: Case }) {
  const { kind, outcome, decisionNote, decisions } = item;
  if (outcome) {
    const isLost = outcome === "lost" || outcome === "company_bears";
    return (
      <>
        <Badge tone={isLost ? "bad" : "good"}>{CASE_OUTCOMES[outcome]}</Badge>
        {decisionNote && <span className="block text-xs text-muted">{decisionNote}</span>}
      </>
    );
  }
  if (decisions.length > 0) return <CaseDecisions item={item} />;
  return <Badge tone="warn">{kind === "missing" ? "يجري البحث" : "تنتظر قراراً"}</Badge>;
}
