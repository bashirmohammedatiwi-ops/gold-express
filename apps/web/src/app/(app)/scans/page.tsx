"use client";

import { can, placeKey, SCAN_KIND_LABELS } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChartBarDecreasing, MonitorPlay } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  ButtonLink,
  FilterSelect,
  ListState,
  LoadMore,
  Panel,
  SearchInput,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { useScanAccess } from "@/features/scans/use-scan-access";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { branchesQuery } from "@/lib/queries";
import { scanSessionsQuery } from "@/lib/work-queries";

export default function ScansPage() {
  const [filters, setFilters] = useFilters("branchId", "kind", "open");
  const { me, scope, allowed } = useScanAccess();
  const [changing, transition] = useTransition();
  const update = (patch: Partial<typeof filters>) => transition(() => setFilters(patch));
  const own = me.scope === "branch";
  const multi = allowed && !own && can(me, "branches.read");
  const directory = useQuery({
    ...branchesQuery,
    queryKey: [...branchesQuery.queryKey, "scans", scope],
    enabled: multi,
    retry: false,
  });
  const choices =
    multi && directory.isSuccess
      ? directory.data.filter((b) => me.scope === "company" || b.regionId === me.regionId)
      : [];
  const { branchId, kind, open } = filters;
  const checking = !!branchId && multi && directory.isPending;
  const problem =
    branchId &&
    (own
      ? branchId !== String(me.branchId)
      : !checking && !choices.some((b) => String(b.id) === branchId))
      ? "الفرع المحدد غير متاح ضمن نطاق عملك."
      : (kind && !Object.hasOwn(SCAN_KIND_LABELS, kind)) ||
          (open && !["true", "false"].includes(open))
        ? "تصفية سجل المسح غير صالحة."
        : undefined;
  const enabled = allowed && !changing && !checking && !problem;
  const base = scanSessionsQuery(filters);
  const query = useInfiniteQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled,
    retry: false,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const ready = enabled && query.isSuccess && !query.isPaused && query.isFetchedAfterMount;
  const branch = own ? me.branchId : Number(branchId) || null;
  const loaded = ready
    ? query.data.pages
        .flatMap((page) => page.items)
        .filter((row) => !branch || row.branchId === branch)
    : [];
  const [search, setSearch] = useState("");
  const term = placeKey(search.toLowerCase());
  const sessions = term
    ? loaded.filter((row) =>
        placeKey(
          [row.id, row.branchName, row.openedByName, row.subject].join(" ").toLowerCase(),
        ).includes(term),
      )
    : loaded;
  const at = queryString({ branchId });
  const reset = () => {
    setSearch("");
    update({ kind: "", branchId: "", open: "" });
  };
  return (
    <Page
      title="سجل فحص الباركود"
      {...(ready && loaded.length > 0 && { download: { name: "scan-sessions", filters } })}
      actions={
        enabled &&
        (own || multi) && (
          <>
            <ButtonLink prefetch={false} href={`/scans/live${at}`}>
              <MonitorPlay aria-hidden className="size-5" />
              المسح الآن
            </ButtonLink>
            <ButtonLink prefetch={false} href={`/scans/refusals${at}`}>
              <ChartBarDecreasing aria-hidden className="size-5" />
              أسباب رفض المسح
            </ButtonLink>
          </>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput label="رقم الجلسة أو الموظف أو الجهة" value={search} onChange={setSearch} />
        {multi && (
          <FilterSelect
            label="الفرع"
            value={branchId}
            disabled={changing || directory.isPending}
            onChange={(e) => update({ branchId: e.target.value })}
          >
            <option value="">كل الفروع</option>
            {branchId && !choices.some((b) => String(b.id) === branchId) && (
              <option disabled value={branchId}>
                خارج القائمة
              </option>
            )}
            <NamedOptions items={choices} />
          </FilterSelect>
        )}
        <FilterSelect
          label="العمل"
          value={filters.kind}
          onChange={(event) => update({ kind: event.target.value })}
        >
          <option value="">كل الأعمال</option>
          <LabelOptions labels={SCAN_KIND_LABELS} />
        </FilterSelect>
        <Toggle
          pressed={filters.open === "true"}
          onChange={(on) => update({ open: on ? "true" : "" })}
        >
          المفتوحة الآن
        </Toggle>
        {open === "false" && (
          <Toggle pressed onChange={() => update({ open: "" })}>
            المنتهية فقط
          </Toggle>
        )}
        {(search || open || branchId || kind) && (
          <Button variant="quiet" onClick={reset}>
            مسح التصفية
          </Button>
        )}
      </div>
      {multi && directory.isError && <ListState query={directory} empty emptyText="" />}
      {!allowed || problem ? (
        <p role="alert">{problem ?? "لا تملك صلاحية قراءة السجل"}</p>
      ) : !enabled || query.isPaused ? (
        <p role="status">بانتظار تحديث السجل…</p>
      ) : (
        <>
          {ready && loaded.length > 0 && (
            <div
              className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted"
              role="status"
            >
              <span>
                المعروض <b>{formatNumber(sessions.length)}</b> من {formatNumber(loaded.length)} جلسة
                محمّلة
              </span>
              <span>
                مفتوحة <b>{formatNumber(sessions.filter((s) => !s.closedAt).length)}</b>
              </span>
              <span>
                شحنات مقبولة <b>{formatNumber(sessions.reduce((n, s) => n + s.scanned, 0))}</b>
              </span>
              <span>
                محاولات غير مقبولة{" "}
                <b>{formatNumber(sessions.reduce((n, s) => n + s.refused, 0))}</b>
              </span>
            </div>
          )}
          {term && (
            <p className="text-sm text-muted">
              البحث في الجلسات المحمّلة فقط. التنزيل يشمل كل الجلسات المطابقة لفلاتر السجل.
            </p>
          )}
          <Panel>
            {sessions.length > 0 && (
              <Table
                head={[
                  "العمل",
                  "الفرع",
                  "فتحه",
                  "بدأ",
                  "الحالة",
                  "شحنات مقبولة",
                  "محاولات غير مقبولة",
                  "",
                ]}
              >
                {sessions.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <span className="font-semibold">{SCAN_KIND_LABELS[session.kind]}</span>
                      <span className="block text-xs text-muted">جلسة {session.id}</span>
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
                      <Link
                        className={`${textLink} inline-flex min-h-11 items-center`}
                        prefetch={false}
                        href={`/scans/${session.id}`}
                        aria-label={`مسحات العمل ${session.id}`}
                      >
                        فتح
                      </Link>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
            <ListState
              query={{
                isPending: !ready && !query.isError,
                error: query.error,
                refetch: query.refetch,
              }}
              empty={sessions.length === 0}
              emptyText={term ? "لا توجد جلسة مطابقة فيما حُمّل." : "لا يوجد مسح هنا."}
            />
            {ready && <LoadMore query={query} />}
          </Panel>
        </>
      )}
    </Page>
  );
}
