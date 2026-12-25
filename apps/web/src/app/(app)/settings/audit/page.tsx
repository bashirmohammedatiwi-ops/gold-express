"use client";

import { AUDIT_ACTIONS, AUDIT_GROUP_LABELS, type AuditEntry, auditChanges } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Button, FilterSelect, ListState, LoadMore, Panel, PanelTitle } from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatDateTime } from "@/lib/format";
import { auditQuery } from "@/lib/queries";

export default function AuditPage() {
  const [filters, setFilters] = useFilters("group", "branchId", "userId");
  const query = useInfiniteQuery({ ...auditQuery(filters), placeholderData: keepPreviousData });
  const entries = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Panel>
      <PanelTitle
        aside={
          <span className="text-xs text-muted">لا أحد يستطيع تعديله أو حذفه، ومنهم الإدارة</span>
        }
      >
        سجل التغييرات
      </PanelTitle>
      <div className="flex flex-wrap gap-2.5 border-b border-line p-4">
        <FilterSelect
          label="النوع"
          value={filters.group}
          onChange={(event) => setFilters({ group: event.target.value })}
        >
          <option value="">كل الأنواع</option>
          <LabelOptions labels={AUDIT_GROUP_LABELS} />
        </FilterSelect>
        <BranchFilter value={filters.branchId} onChange={(branchId) => setFilters({ branchId })} />
        {filters.userId && (
          <Button variant="secondary" onClick={() => setFilters({ userId: "" })}>
            نشاط شخص واحد
            <X aria-label="إلغاء" className="size-4" />
          </Button>
        )}
      </div>
      <ol className="divide-y divide-line">
        {entries.map((entry) => (
          <Entry key={entry.id} entry={entry} />
        ))}
      </ol>
      <ListState query={query} empty={entries.length === 0} emptyText="لا توجد تغييرات هنا بعد." />
      <LoadMore query={query} />
    </Panel>
  );
}

function Entry({ entry }: { entry: AuditEntry }) {
  const changes = auditChanges(entry);
  return (
    <li className="grid gap-x-6 gap-y-1 px-5 py-4 text-sm sm:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <p>
          <span className="font-semibold">{entry.actorName ?? "النظام"}</span>{" "}
          {AUDIT_ACTIONS[entry.action]}
          {!entry.onSelf && entry.entityLabel && (
            <>
              : <span className="font-medium">{entry.entityLabel}</span>
            </>
          )}
        </p>
        {changes.length > 0 && (
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {changes.map(({ field, label, before, after }) => (
              <div key={field} className="flex gap-1.5">
                <dt className="text-muted">{label}:</dt>
                <dd>
                  {before !== null && (
                    <>
                      <bdi className="text-muted line-through">{before}</bdi>{" "}
                      <span className="text-muted">صار</span>{" "}
                    </>
                  )}
                  <bdi>{after}</bdi>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>
      <p className="text-xs text-muted sm:text-end">
        <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
        <span className="block">
          {entry.branchName}
          {entry.branchName && entry.ip && "، "}
          {entry.ip && <bdi dir="ltr">{entry.ip}</bdi>}
        </span>
      </p>
    </li>
  );
}
