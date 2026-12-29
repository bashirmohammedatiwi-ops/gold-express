"use client";

import {
  dayOfText,
  daysAgo,
  formatShare,
  SCAN_DAYS,
  SCAN_OUTCOME_LABELS,
  SCAN_OUTCOMES,
  type ScanOutcome,
  scanReasonLabel,
  scanSuccess,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import {
  FilterDate,
  Headline,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Toggle,
} from "@/components/ui";
import type { WorkBranch } from "@/components/with-branch";
import { DownloadButton } from "@/features/downloads/download-button";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatNumber, isoDate } from "@/lib/format";
import { scanRefusalsQuery, scansQuery } from "@/lib/work-queries";
import { ReasonBars } from "./reason-bars";
import { ScanTable } from "./scan-table";

const PERIODS = [
  { from: daysAgo(0), label: "اليوم" },
  { from: daysAgo(6), label: "7 أيام" },
  { from: daysAgo(29), label: "30 يوماً" },
];
const LIST = "list";

/** لماذا رُفضت المسحات في هذا الفرع. كل عدد يفتح مسحاته تحته */
export function RefusalReport({ branch: { id, name, back } }: { branch: WorkBranch }) {
  const [filters, setFilters] = useFilters("branchId", "from", "to", "outcome", "reason");
  const from = filters.from || daysAgo(0);
  const to = filters.to || daysAgo(0);
  const period = { branchId: id, from, to };
  const outcome = SCAN_OUTCOMES.find((one) => one === filters.outcome) ?? "refused";
  const { reason } = filters;

  const report = useQuery({ ...scanRefusalsQuery(period), placeholderData: keepPreviousData });
  const shown = { ...period, outcome, reason };
  const list = useInfiniteQuery({ ...scansQuery(shown), placeholderData: keepPreviousData });
  const scans = list.data?.pages.flatMap((page) => page.items) ?? [];
  const hrefOf = (to: ScanOutcome, why = "") =>
    `/scans/refusals${queryString({ ...filters, outcome: to, reason: why })}#${LIST}`;
  const { data } = report;
  const isQuiet = data && SCAN_OUTCOMES.every((one) => data.outcomes[one] === 0);
  return (
    <Page
      title="أسباب رفض المسح"
      description={name}
      back={back ?? { href: "/scans", label: "رجوع إلى سجل المسح" }}
      download={{ name: "scan-refusals", filters: period }}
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
            onChange={() => setFilters({ from: first, to: daysAgo(0) })}
          >
            {label}
          </Toggle>
        ))}
        <FilterDate
          label="من يوم"
          value={dayOfText(from)}
          min={isoDate(1 - SCAN_DAYS)}
          max={dayOfText(to)}
          onChange={(event) => event.target.value && setFilters({ from: event.target.value, to })}
        />
        <FilterDate
          label="إلى يوم"
          value={dayOfText(to)}
          min={dayOfText(from)}
          max={isoDate()}
          onChange={(event) => event.target.value && setFilters({ from, to: event.target.value })}
        />
      </div>
      {isQuiet ? (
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
            <Panel id={LIST}>
              <PanelTitle
                aside={
                  scans.length > 0 && (
                    <DownloadButton name="scans" filters={shown} label="تنزيل هذه المسحات" />
                  )
                }
              >
                {reason
                  ? `${SCAN_OUTCOME_LABELS[outcome]}: ${scanReasonLabel(reason)}`
                  : SCAN_OUTCOME_LABELS[outcome]}
              </PanelTitle>
              {scans.length > 0 && <ScanTable scans={scans} isAnswered={reason !== ""} />}
              <ListState query={list} empty={scans.length === 0} emptyText="لا مسحات هنا." />
              <LoadMore query={list} />
            </Panel>
          </div>
        </>
      )}
    </Page>
  );
}
