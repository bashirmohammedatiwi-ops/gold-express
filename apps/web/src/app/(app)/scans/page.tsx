"use client";

import { SCAN_KIND_LABELS } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { SectionTabs } from "@/components/section-tabs";
import {
  Badge,
  FilterSelect,
  ListState,
  LoadMore,
  OpenLink,
  Panel,
  Table,
  Toggle,
} from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { STORE_TABS } from "@/lib/nav-tabs";
import { scanSessionsQuery } from "@/lib/work-queries";

export default function ScansPage() {
  const [filters, setFilters] = useFilters("branchId", "kind", "open");
  const query = useInfiniteQuery({
    ...scanSessionsQuery(filters),
    placeholderData: keepPreviousData,
  });
  const sessions = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      title="سجل المسح"
      description="كل عمل مسح، ومن فتحه، وما رُفض فيه"
      header={<SectionTabs label="شاشات العمليات" tabs={STORE_TABS} />}
      download={{ name: "scan-sessions", filters }}
    >
      <div className="flex flex-wrap gap-2.5">
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
        <FilterSelect
          label="العمل"
          value={filters.kind}
          onChange={(event) => setFilters({ kind: event.target.value })}
        >
          <option value="">كل الأعمال</option>
          <LabelOptions labels={SCAN_KIND_LABELS} />
        </FilterSelect>
        <Toggle
          pressed={filters.open === "true"}
          onChange={(on) => setFilters({ open: on ? "true" : "" })}
        >
          المفتوحة الآن
        </Toggle>
      </div>
      <Panel>
        {sessions.length > 0 && (
          <Table head={["العمل", "الفرع", "فتحه", "بدأ", "الحالة", "قُبل", "رُفض", ""]}>
            {sessions.map((session) => (
              <tr key={session.id}>
                <td>
                  <span className="font-semibold">{SCAN_KIND_LABELS[session.kind]}</span>
                  {session.subject && (
                    <span className="block text-xs text-muted">{session.subject}</span>
                  )}
                </td>
                <td>{session.branchName}</td>
                <td>{session.openedByName}</td>
                <td className="whitespace-nowrap">{formatMoment(session.openedAt)}</td>
                <td>
                  <Badge tone={session.closedAt ? "good" : "warn"}>
                    {session.closedAt ? "انتهى" : "مفتوح"}
                  </Badge>
                </td>
                <td className="tabular-nums">{formatNumber(session.scanned)}</td>
                <td className="tabular-nums">{formatNumber(session.refused)}</td>
                <td className="text-end">
                  <OpenLink href={`/scans/${session.id}`} label={`مسحات العمل ${session.id}`} />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState query={query} empty={sessions.length === 0} emptyText="لا يوجد مسح هنا." />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}
