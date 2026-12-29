"use client";

import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, LoadMore, Panel, textLink } from "@/components/ui";
import { AuditRow } from "@/features/audit/audit-entry";
import { AUDIT_FILTERS, AuditFilterBar } from "@/features/audit/audit-filters";
import { useFilters } from "@/lib/filters";
import { auditQuery } from "@/lib/queries";

export default function AuditPage() {
  const [filters, setFilters] = useFilters(...AUDIT_FILTERS);
  const query = useInfiniteQuery({ ...auditQuery(filters), placeholderData: keepPreviousData });
  const entries = query.data?.pages.flatMap((page) => page.items) ?? [];
  const isSearching = Object.values(filters).some(Boolean);
  return (
    <Panel>
      <AuditFilterBar filters={filters} onChange={setFilters} />
      {filters.number && (
        <p className="border-b border-line bg-sand px-5 py-3 text-sm">
          هنا من غيّر بياناتها.{" "}
          <Link href={`/shipments/${filters.number}`} className={textLink}>
            أين ذهبت ومن استلمها في صفحة الشحنة
          </Link>
        </p>
      )}
      <ol className="divide-y divide-line">
        {entries.map((entry) => (
          <AuditRow key={entry.id} entry={entry} />
        ))}
      </ol>
      <ListState
        query={query}
        empty={entries.length === 0}
        emptyText={isSearching ? "لا تغيير بهذا البحث." : "لا توجد تغييرات هنا بعد."}
      />
      <LoadMore query={query} />
    </Panel>
  );
}
