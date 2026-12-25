"use client";

import { CASE_OUTCOMES, type Case } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Badge, ListState, LoadMore, Panel, Table, Toggle, textLink } from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { casesQuery } from "@/lib/work-queries";

/** البحث الجاري هو الأصل، والمغلقة عند الطلب */
export default function CasesPage() {
  const [filters, setFilters] = useFilters("branchId", "show");
  const isClosed = filters.show === "closed";
  const shown = { branchId: filters.branchId, open: String(!isClosed) };
  const query = useInfiniteQuery({ ...casesQuery(shown), placeholderData: keepPreviousData });
  const cases = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      title="القضايا"
      description="شحنات لم تُعثر عليها. تُغلق وحدها إذا مُسحت في أي مكان"
      download={{ name: "cases", filters: shown }}
    >
      <div className="flex flex-wrap gap-2.5">
        <Toggle pressed={!isClosed} onChange={() => setFilters({ show: "" })}>
          يجري البحث
        </Toggle>
        <Toggle pressed={isClosed} onChange={() => setFilters({ show: "closed" })}>
          أُغلقت
        </Toggle>
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
      </div>
      <Panel>
        {cases.length > 0 && (
          <Table
            head={["الشحنة", "الفرع", "بعهدة", "القيمة (د.ع)", "ما كُتب عنها", "فُتحت", "الحالة"]}
          >
            {cases.map((item) => (
              <tr key={item.id}>
                <td>
                  <Link href={`/shipments/${item.number}`} className={textLink}>
                    <bdi dir="ltr">{item.number}</bdi>
                  </Link>
                </td>
                <td className="whitespace-nowrap">{item.branchName}</td>
                <td>{item.heldByName}</td>
                <td className="tabular-nums">{formatNumber(item.value)}</td>
                <td className="min-w-48">{item.note}</td>
                <td className="whitespace-nowrap">
                  {formatMoment(item.openedAt)}
                  <span className="block text-xs text-muted">{item.openedByName}</span>
                </td>
                <td>
                  <CaseBadge outcome={item.outcome} />
                </td>
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={cases.length === 0}
          emptyText={isClosed ? "لا توجد قضايا مغلقة." : "لا توجد شحنة ناقصة الآن."}
        />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

function CaseBadge({ outcome }: { outcome: Case["outcome"] }) {
  if (outcome === null) return <Badge tone="warn">يُبحث عنها</Badge>;
  return <Badge tone={outcome === "found" ? "good" : "bad"}>{CASE_OUTCOMES[outcome]}</Badge>;
}
