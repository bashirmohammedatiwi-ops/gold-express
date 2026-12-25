"use client";

import { AUDIT_ACTIONS, AUDIT_FIELD_LABELS, type AuditEntry } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FilterSelect, ListState, LoadMore, PageHeader, Panel } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { auditQuery, branchesQuery } from "@/lib/queries";

const GROUPS = { auth: "الدخول", user: "المستخدمون", branch: "الفروع", region: "الأقاليم" };

export default function AuditPage() {
  const [filters, setFilters] = useState({ group: "", branchId: "" });
  const query = useInfiniteQuery({ ...auditQuery(filters), placeholderData: keepPreviousData });
  const branches = useQuery(branchesQuery);
  const entries = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <PageHeader
        title="سجل التغييرات"
        description="من غيّر، وماذا، ومتى. لا أحد يستطيع تعديل هذا السجل أو حذفه، ومنهم الإدارة."
      />
      <Panel>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          <FilterSelect
            label="النوع"
            value={filters.group}
            onChange={(event) => setFilters({ ...filters, group: event.target.value })}
          >
            <option value="">كل الأنواع</option>
            {Object.entries(GROUPS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </FilterSelect>
          {(branches.data?.length ?? 0) > 1 && (
            <FilterSelect
              label="الفرع"
              value={filters.branchId}
              onChange={(event) => setFilters({ ...filters, branchId: event.target.value })}
            >
              <option value="">كل الفروع</option>
              {branches.data?.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </FilterSelect>
          )}
        </div>
        <ol className="divide-y divide-line">
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </ol>
        <ListState
          query={query}
          empty={entries.length === 0}
          emptyText="لا توجد تغييرات هنا بعد."
        />
        <LoadMore query={query} />
      </Panel>
    </>
  );
}

function show(value: unknown): string {
  if (value === true) return "فعال";
  if (value === false) return "متوقف";
  return value === null || value === undefined ? "فارغ" : String(value);
}

function Entry({ entry }: { entry: AuditEntry }) {
  const own = entry.actorName === entry.entityLabel;
  const fields = Object.entries(entry.after ?? {}).filter(
    ([, value]) => entry.before !== null || value !== null,
  );
  return (
    <li className="grid gap-x-6 gap-y-1 px-5 py-4 text-sm sm:grid-cols-[1fr_auto]">
      <div className="min-w-0">
        <p>
          <span className="font-semibold">{entry.actorName ?? "النظام"}</span>{" "}
          {AUDIT_ACTIONS[entry.action]}
          {!own && entry.entityLabel && (
            <>
              : <span className="font-medium">{entry.entityLabel}</span>
            </>
          )}
        </p>
        {fields.length > 0 && (
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
            {fields.map(([key, value]) => (
              <div key={key} className="flex gap-1.5">
                <dt className="text-muted">{AUDIT_FIELD_LABELS[key] ?? key}:</dt>
                <dd>
                  {entry.before && (
                    <>
                      <bdi className="text-muted line-through">{show(entry.before[key])}</bdi>{" "}
                      <span className="text-muted">صار</span>{" "}
                    </>
                  )}
                  <bdi>{show(value)}</bdi>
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
          {entry.branchName && entry.ip && " · "}
          {entry.ip && <bdi dir="ltr">{entry.ip}</bdi>}
        </span>
      </p>
    </li>
  );
}
