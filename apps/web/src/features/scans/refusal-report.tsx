"use client";

import {
  addDays,
  dayOfText,
  daysAgo,
  formatShare,
  normalizeCode,
  outcomeOf,
  SCAN_DAYS,
  SCAN_OUTCOME_LABELS,
  SCAN_OUTCOMES,
  type ScanOutcome,
  scanReasonLabel,
  scanSuccess,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { Page } from "@/components/page";
import {
  Button,
  FilterDate,
  Headline,
  ListState,
  LoadMore,
  Notice,
  Panel,
  PanelTitle,
  Toggle,
  textLink,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { DownloadButton } from "@/features/downloads/download-button";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { scanRefusalsQuery, scansQuery } from "@/lib/work-queries";
import { ReasonBars } from "./reason-bars";
import { RecurringRefusals } from "./recurring-refusals";
import { ScanTable } from "./scan-table";
import { useScanAccess } from "./use-scan-access";

const PERIODS = [
  { from: daysAgo(0), label: "اليوم" },
  { from: daysAgo(6), label: "7 أيام" },
  { from: daysAgo(29), label: "30 يوماً" },
];
const LIST = "list";
function validDay(value: string) {
  if (/^today(-\d{1,3})?$/.test(value)) return dayOfText(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
    ? value
    : null;
}

/** لماذا رُفضت المسحات في هذا الفرع. كل عدد يفتح مسحاته تحته */
export function RefusalReport({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const [filters, setFilters] = useFilters(
    "branchId",
    "from",
    "to",
    "outcome",
    "reason",
    "code",
    "codePage",
  );
  const { allowed, scope, me } = useScanAccess();
  const from = filters.from || daysAgo(0);
  const to = filters.to || daysAgo(0);
  const first = validDay(from);
  const last = validDay(to);
  const period = { branchId: id, from: first ?? "", to: last ?? "" };
  const code = normalizeCode(filters.code);
  const outcome = code
    ? "refused"
    : (SCAN_OUTCOMES.find((one) => one === filters.outcome) ?? "refused");
  const reason = code ? "" : filters.reason;
  const codePage = Number(filters.codePage || 1);
  const changePeriod = (range: { from: string; to: string }) =>
    setFilters({ ...range, codePage: "", code: "", reason: "" });
  const canRead = allowed && (me.scope !== "branch" || me.branchId === id);
  const invalid =
    !first ||
    !last ||
    last < first ||
    (Date.parse(last) - Date.parse(first)) / 86400000 >= SCAN_DAYS
      ? `اختر فترة صحيحة لا تتجاوز ${formatNumber(SCAN_DAYS)} يوماً.`
      : (filters.codePage && !/^[1-9]\d{0,6}$/.test(filters.codePage)) ||
          codePage > 1000000 ||
          (filters.outcome && filters.outcome !== outcome) ||
          (reason &&
            (reason.length > 60 ||
              outcomeOf(reason) !== outcome ||
              Object.hasOwn(Object.prototype, reason))) ||
          (filters.code && (!code || code.length > 120))
        ? "بيانات التصفية في الرابط غير صالحة."
        : undefined;
  const reportBase = scanRefusalsQuery({ ...period, codePage: String(codePage) });
  const report = useQuery({
    ...reportBase,
    queryKey: [...reportBase.queryKey, scope],
    enabled: canRead && !invalid,
    retry: false,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const data =
    canRead &&
    !invalid &&
    report.isSuccess &&
    report.isFetchedAfterMount &&
    !report.isPlaceholderData &&
    !report.isPaused
      ? report.data
      : undefined;
  const shown = { ...period, outcome, reason, code };
  const listBase = scansQuery(shown);
  const hasRows = !!data && data.outcomes[outcome] > 0;
  const list = useInfiniteQuery({
    ...listBase,
    queryKey: [...listBase.queryKey, scope],
    enabled: hasRows,
    retry: false,
    refetchOnMount: "always",
    staleTime: 0,
  });
  const visible =
    hasRows &&
    list.isSuccess &&
    list.isFetchedAfterMount &&
    !list.isPlaceholderData &&
    !list.isPaused;
  const scans = visible ? list.data.pages.flatMap((page) => page.items) : [];
  const hrefOf = (to: ScanOutcome, why = "", reference = "") =>
    `/scans/refusals${queryString({ ...filters, outcome: to, reason: why, code: reference })}#${LIST}`;
  const isQuiet = data && SCAN_OUTCOMES.every((one) => data.outcomes[one] === 0);
  const backTo = back ?? { href: "/scans", label: "رجوع إلى سجل فحص الباركود" };
  if (!canRead || invalid)
    return (
      <Page title="أسباب رفض المسح" description={name} back={backTo}>
        <Notice tone="warn">
          <p role="alert">{!canRead ? "لا تملك صلاحية متابعة المسح" : invalid}</p>
        </Notice>
        {canRead && (
          <Button
            variant="secondary"
            onClick={() =>
              setFilters({ from: "", to: "", outcome: "", reason: "", code: "", codePage: "" })
            }
          >
            العودة إلى تقرير اليوم
          </Button>
        )}
      </Page>
    );
  return (
    <Page
      title="أسباب رفض المسح"
      description={name}
      back={backTo}
      {...(data && !isQuiet && { download: { name: "scan-refusals", filters: period } })}
      header={
        data &&
        !isQuiet && (
          <Headline
            value={formatShare(scanSuccess(data.outcomes))}
            label="من المسحات نجحت"
            figures={SCAN_OUTCOMES.map((one) => ({
              label: SCAN_OUTCOME_LABELS[one],
              value: formatNumber(data.outcomes[one]),
              href: hrefOf(one),
              isAlert: one === "refused" && data.outcomes.refused > 0,
            }))}
          />
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        {PERIODS.map(({ from: first, label }) => (
          <Toggle
            key={first}
            pressed={from === first && to === daysAgo(0)}
            onChange={() => changePeriod({ from: first, to: daysAgo(0) })}
          >
            {label}
          </Toggle>
        ))}
        <FilterDate
          label="من يوم"
          value={dayOfText(from)}
          max={dayOfText(to)}
          onChange={(event) =>
            event.target.value &&
            changePeriod({
              from: event.target.value,
              to:
                dayOfText(to) > addDays(event.target.value, SCAN_DAYS - 1)
                  ? event.target.value
                  : to,
            })
          }
        />
        <FilterDate
          label="إلى يوم"
          value={dayOfText(to)}
          min={dayOfText(from)}
          max={addDays(dayOfText(from), SCAN_DAYS - 1)}
          onChange={(event) => event.target.value && changePeriod({ from, to: event.target.value })}
        />
      </div>
      {!data ? (
        <Panel>
          {report.isPaused ? (
            <p className="p-4" role="status">
              بانتظار الاتصال لتحديث التقرير.
            </p>
          ) : (
            <ListState
              query={{ error: report.error, refetch: report.refetch, isPending: !report.isError }}
              empty={false}
              emptyText=""
            />
          )}
        </Panel>
      ) : isQuiet ? (
        <Panel>
          <ListState query={report} empty emptyText="لم يُمسح شيء في هذه الأيام." />
        </Panel>
      ) : (
        <>
          <p className="text-muted">
            النسبة من المقبول والمرفوض وحدهما: ما مُسح مرتين وما سُئل عنه ليس خطأ. وتبقى المسحات{" "}
            {formatNumber(SCAN_DAYS)} يوماً.
          </p>
          <div className="grid items-start gap-4.5 xl:grid-cols-[22rem_1fr]">
            <div className="grid min-w-0 gap-4.5">
              <Panel>
                <PanelTitle>لماذا رُفضت</PanelTitle>
                {data && data.reasons.length > 0 && (
                  <ReasonBars
                    reasons={data.reasons}
                    chosen={reason}
                    hrefOf={(why) => hrefOf("refused", why)}
                  />
                )}
                <ListState
                  query={report}
                  empty={data?.reasons.length === 0}
                  emptyText="لم تُرفض مسحة في هذه الأيام."
                />
              </Panel>
              {data && (data.outcomes.refused > 0 || codePage > 1) && (
                <RecurringRefusals
                  data={data}
                  page={codePage}
                  selected={code}
                  hrefOf={(value) => hrefOf("refused", "", value)}
                  onPage={(page) => setFilters({ codePage: String(page) })}
                />
              )}
            </div>
            <Panel key={JSON.stringify(shown)} id={LIST}>
              <PanelTitle
                aside={
                  scans.length > 0 && (
                    <DownloadButton name="scans" filters={shown} label="تنزيل هذه المسحات" />
                  )
                }
              >
                {code ? (
                  <span className="break-all">
                    رُفضت للرمز <bdi dir="ltr">{code}</bdi>
                  </span>
                ) : reason ? (
                  <span className="wrap-anywhere">{`${SCAN_OUTCOME_LABELS[outcome]}: ${scanReasonLabel(reason)}`}</span>
                ) : (
                  SCAN_OUTCOME_LABELS[outcome]
                )}
              </PanelTitle>
              {(code || (reason && outcome === "refused")) && (
                <Link
                  prefetch={false}
                  className={`${textLink} inline-block px-5 pb-3`}
                  href={hrefOf("refused")}
                >
                  كل المسحات المرفوضة
                </Link>
              )}
              {scans.length > 0 && <ScanTable scans={scans} isAnswered={reason !== ""} />}
              {hasRows && list.isPaused ? (
                <p role="status" className="p-4">
                  بانتظار الاتصال لتحديث المسحات.
                </p>
              ) : (
                <ListState
                  query={{
                    error: hasRows ? list.error : null,
                    isPending: hasRows && !visible && !list.isError,
                    refetch: list.refetch,
                  }}
                  empty={scans.length === 0}
                  emptyText="لا مسحات هنا."
                />
              )}
              {visible && (!list.isFetching || list.isFetchingNextPage) && (
                <LoadMore query={list} />
              )}
            </Panel>
          </div>
        </>
      )}
    </Page>
  );
}
