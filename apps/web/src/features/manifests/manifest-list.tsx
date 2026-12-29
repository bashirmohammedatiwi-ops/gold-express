"use client";

import { can, dayOfText, type Manifest, STILL_WITH_HIM, toLatinDigits } from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useState, useTransition } from "react";
import { NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  FilterDate,
  FilterSelect,
  ListState,
  LoadMore,
  Notice,
  OpenLink,
  Panel,
  SearchInput,
  Table,
  Toggle,
} from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber, namedDay } from "@/lib/format";
import { branchesQuery } from "@/lib/queries";
import { manifestsQuery } from "@/lib/work-queries";
import { useManifestScope, validId } from "./use-manifest-scope";

const validDay = (day: string) =>
  /^today(-\d{1,3})?$/.test(day) ||
  (/^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

/** سجل خروج المندوبين: كل قائمة خرجوا بها، كم سُلّم منها وكم رجع وكم بقي معهم */
export function ManifestList() {
  const { me, scope, allowed } = useManifestScope();
  const [filters, setFilters] = useFilters("q", "day", "branchId", "courierId");
  const { branchId, day, courierId } = filters;
  const [draft, setDraft] = useState<string>();
  const [changing, transition] = useTransition();
  const text = draft ?? filters.q;
  const q = toLatinDigits(text.trim());
  const writing = q !== toLatinDigits(filters.q.trim());
  if (draft !== undefined && draft === filters.q) setDraft(undefined);
  useEffect(() => {
    const clear = () => setDraft(undefined);
    window.addEventListener("popstate", clear);
    return () => window.removeEventListener("popstate", clear);
  }, []);
  const change = (patch: Partial<typeof filters>) => transition(() => setFilters({ q, ...patch }));
  // لا نطلب القائمة السابقة ولا ننزّلها خلال مهلة الكتابة.
  // biome-ignore lint/correctness/useExhaustiveDependencies: تتجدد المهلة عند تغير النص أو فلاتر الرابط فقط
  useEffect(() => {
    if (!writing || changing || q.length > 60) return;
    const timer = setTimeout(() => change({ q }), 250);
    return () => clearTimeout(timer);
  }, [q, writing, changing, day, courierId, branchId]);
  const own = me.scope === "branch";
  const multi = allowed && !own && can(me, "branches.read");
  const directory = useQuery({
    ...branchesQuery,
    queryKey: ["branches", "manifests", scope],
    enabled: multi,
    retry: false,
  });
  const branches =
    multi && directory.isSuccess
      ? directory.data.filter((b) => me.scope === "company" || b.regionId === me.regionId)
      : [];
  const checking = !!branchId && multi && directory.isPending;
  const invalidDay = !!day && !validDay(day);
  const problem = invalidDay
    ? "تاريخ الخروج غير صالح. اختر يوماً آخر."
    : courierId && !uuid.test(courierId)
      ? "معرّف المندوب غير صالح."
      : branchId &&
          (!validId(branchId) ||
            (own
              ? String(me.branchId) !== branchId
              : !checking && !branches.some((b) => String(b.id) === branchId)))
        ? "الفرع المحدد غير متاح في نطاق عملك."
        : q.length > 60
          ? "اكتب 60 حرفاً أو أقل."
          : undefined;
  const ready = allowed && !checking && !problem && !writing && !changing;
  const applied = {
    ...filters,
    q: toLatinDigits(filters.q.trim()),
    day: invalidDay ? "" : dayOfText(day),
  };
  const base = manifestsQuery(applied);
  const query = useInfiniteQuery({
    ...base,
    queryKey: [...base.queryKey, scope],
    enabled: ready,
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const visible =
    ready &&
    query.isSuccess &&
    query.isFetchedAfterMount &&
    !query.isPlaceholderData &&
    !query.isPaused;
  const manifests = visible
    ? query.data.pages
        .flatMap((page) => page.items)
        .filter(
          (m) =>
            (!own || me.branchId === m.branchId) &&
            (!branchId || String(m.branchId) === branchId) &&
            (!courierId || m.courierId === courierId.toLowerCase()) &&
            (!applied.day || m.day === applied.day),
        )
    : [];
  const courier = courierId ? manifests[0]?.courierName : undefined;
  const narrowed = !!(text || day || courierId || branchId);
  if (!allowed)
    return (
      <Page title="منفيست التوصيل">
        <Notice tone="warn">لا تتوفر صلاحية قراءة الكشوف في نطاق العمل الحالي.</Notice>
      </Page>
    );
  return (
    <Page
      title={courier ? `خروج ${courier}` : "منفيست التوصيل"}
      {...(visible &&
        manifests.length > 0 && { download: { name: "manifests", filters: applied } })}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput label="رقم الكشف أو أي شحنة فيه" value={text} onChange={setDraft} />
        <FilterDate
          label="اليوم"
          value={applied.day}
          onChange={(event) => change({ day: event.target.value })}
        />
        {multi && branches.length > 0 && (
          <FilterSelect
            label="الفرع"
            value={branchId}
            onChange={(event) => change({ branchId: event.target.value })}
          >
            <option value="">كل الفروع</option>
            {branchId && !branches.some((b) => String(b.id) === branchId) && (
              <option disabled value={branchId}>
                خارج القائمة
              </option>
            )}
            <NamedOptions items={branches} />
          </FilterSelect>
        )}
        {courierId && (
          <Toggle pressed onChange={() => change({ courierId: "" })}>
            <span className="max-w-48 truncate">{courier ?? "هذا المندوب"} وحده</span>
          </Toggle>
        )}
        {narrowed && (
          <Button
            variant="quiet"
            onClick={() => {
              setDraft("");
              change({ q: "", branchId: "", day: "", courierId: "" });
            }}
          >
            مسح التصفية
          </Button>
        )}
      </div>
      {multi && directory.isError && (
        <Notice tone="warn">
          تعذّر تحديث دليل الفروع.{" "}
          <Button variant="secondary" onClick={() => void directory.refetch()}>
            أعد تحميل الفروع
          </Button>
        </Notice>
      )}
      {problem ? (
        <Notice tone="warn">
          <span role="alert">{problem}</span>
        </Notice>
      ) : !ready || query.isPaused ? (
        <p role="status">
          {query.isPaused ? "بانتظار الاتصال لتحديث الكشوف." : "جارٍ البحث في الكشوف…"}
        </p>
      ) : (
        <Panel>
          {manifests.length > 0 && (
            <>
              <div
                className="flex flex-wrap gap-x-5 gap-y-1 px-4 py-3 text-sm text-muted"
                role="status"
              >
                <span>
                  الكشوف المحمّلة <b>{formatNumber(manifests.length)}</b>
                </span>
                <span>
                  الشحنات <b>{formatNumber(manifests.reduce((n, m) => n + m.count, 0))}</b>
                </span>
                <span>
                  ما زالت مع المندوبين{" "}
                  <b>{formatNumber(manifests.reduce((n, m) => n + m.left, 0))}</b>
                </span>
              </div>
              <ManifestTable manifests={manifests} />
            </>
          )}
          <ListState
            query={{
              error: query.error,
              refetch: query.refetch,
              isPending: !visible && !query.isError,
            }}
            empty={manifests.length === 0}
            emptyText={narrowed ? "لا كشف بهذا الاختيار." : "لم يخرج مندوب بقائمة بعد."}
          />
          {visible && (!query.isFetching || query.isFetchingNextPage) && <LoadMore query={query} />}
        </Panel>
      )}
    </Page>
  );
}

const ManifestTable = ({ manifests }: { manifests: Manifest[] }) => (
  <Table head={["الكشف", "خرج", "الشحنات", "سُلّمت", "رجعت", STILL_WITH_HIM, ""]}>
    {manifests.map((manifest) => (
      <tr key={manifest.id}>
        <td>
          <b className="font-semibold wrap-anywhere">{manifest.courierName}</b>
          <span className="block text-xs text-muted tabular-nums">
            كشف {manifest.id} · {manifest.branchName}
          </span>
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
