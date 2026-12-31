"use client";

import {
  CASE_KIND_LABELS,
  CASE_VIEW_CODES,
  CASE_VIEWS,
  type Case,
  type CaseCounts,
  type CaseView,
  can,
  toLatinDigits,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Clock, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useReducer, useState } from "react";
import { BranchFilter, LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { PhoneFilters } from "@/components/phone-filters";
import {
  Button,
  Dot,
  FilterSelect,
  Headline,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Pick,
  Picks,
  Row,
  Rows,
  Strip,
  Toggle,
  textLink,
  WorkColumns,
} from "@/components/ui";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { useChosen } from "@/lib/use-chosen";
import { useIsWide } from "@/lib/use-is-wide";
import { caseCountsQuery, casesQuery } from "@/lib/work-queries";
import { isLate, openCases, stateOf, toneOf } from "./case-state";
import { CaseContent } from "./case-work";
import { ReportDialog } from "./report-dialog";
import { useCaseDetail } from "./use-case-detail";

const EMPTY: Record<CaseView, string> = {
  mine: "لا شيء ينتظرك الآن.",
  working: "لا قضية عند الموظفين.",
  waiting: "لا ننتظر أحداً.",
  deciding: "لا قضية تنتظر قراراً.",
  closed: "لا توجد قضايا مغلقة.",
};

/** كل القضايا بحسب عند من هي الآن. الأقرب موعداً أولاً */
export function CaseList() {
  const scope = useTicketScope();
  const me = useMe();
  if (!scope || !can(me, "shipments.read"))
    return (
      <Page narrow title="القضايا">
        <Panel>
          <p role="alert" className="p-5">
            تعذّر التحقق من صلاحية قراءة القضايا.
          </p>
        </Panel>
      </Page>
    );
  return <ScopedList key={scope} scope={scope} />;
}
function ScopedList({ scope }: { scope: string }) {
  const me = useMe();
  const router = useRouter();
  const [filters, setFilters] = useFilters("view", "branchId", "kind", "id");
  const [reporting, setReporting] = useState(false);
  const { kind } = filters;
  const branchId = toLatinDigits(filters.branchId.trim());
  const caseId = toLatinDigits(filters.id.trim());
  const views = CASE_VIEW_CODES.filter((code) => code !== "mine" || can(me, "cases.work"));
  const valid =
    (!kind || Object.hasOwn(CASE_KIND_LABELS, kind)) &&
    (!filters.branchId || validId(branchId)) &&
    (!filters.id || validId(caseId)) &&
    (!filters.view || views.some((code) => code === filters.view));
  const archive = filters.view === "closed";
  const counting = useQuery({
    ...caseCountsQuery(branchId, scope, kind, archive ? "closed" : undefined, me.id),
    enabled: valid,
  });
  const counts = counting.isSuccess ? counting.data : undefined;
  const asked = views.find((code) => code === filters.view);
  const view = asked ?? (views.includes("mine") && counts?.views.mine ? "mine" : "working");
  const shown = { view, branchId, kind };
  const query = useInfiniteQuery({
    ...casesQuery(shown, scope, me.id),
    enabled: valid && (asked !== undefined || counting.isSuccess),
  });
  const ready = valid && query.isSuccess && counting.isSuccess;
  const cases = ready ? query.data.pages.flatMap((page) => page.items) : [];
  const isWide = useIsWide();
  const chosen = useChosen({
    asked: valid ? Number(caseId) || undefined : undefined,
    list: JSON.stringify(shown),
    first: cases[0]?.id,
  });
  if (!valid)
    return (
      <Page narrow title="القضايا">
        <Panel>
          <div className="grid justify-items-start gap-3 p-5">
            <p role="alert">تعذّر تطبيق فلاتر القضايا. راجع الرابط أو أزل الفلاتر.</p>
            <Button
              variant="secondary"
              onClick={() => setFilters({ branchId: "", view: "", kind: "", id: "" })}
            >
              إزالة الفلاتر
            </Button>
          </div>
        </Panel>
      </Page>
    );
  const list = (
    <div className="flex flex-col gap-5">
      <Panel>
        {archive && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <h2 className="font-semibold">أرشيف القضايا المغلقة</h2>
            <p role="status" className="text-sm text-muted tabular-nums">
              {counts && query.data
                ? `المعروض ${formatNumber(cases.length)} من ${formatNumber(counts.views.closed)} · كل الفترات`
                : "كل الفترات"}
            </p>
          </div>
        )}
        {cases.length > 0 && (
          <CasePicks
            cases={cases}
            chosen={isWide ? chosen : undefined}
            hrefOf={(id) => (isWide ? queryString({ ...filters, view, id }) : `/cases/${id}`)}
          />
        )}
        {!counting.isSuccess ? (
          <ListState query={counting} empty={false} emptyText="" />
        ) : (
          <ListState query={query} empty={cases.length === 0} emptyText={EMPTY[view]} />
        )}
        {ready && <LoadMore query={query} />}
      </Panel>
      {counts && counts.repeated.length > 0 && (
        <RepeatedPanel
          repeated={counts.repeated}
          hrefOf={(at, repeatedKind) => `/cases?view=${view}&branchId=${at}&kind=${repeatedKind}`}
        />
      )}
    </div>
  );
  return (
    <Page
      title="القضايا"
      header={counts && <Totals counts={counts} />}
      download={ready ? { name: "cases", filters: shown } : undefined}
      actions={
        can(me, "cases.work") && (
          <Button variant="secondary" onClick={() => setReporting(true)}>
            <Plus aria-hidden className="size-4" />
            بلّغ عن مشكلة
          </Button>
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <fieldset className="min-w-0 max-sm:w-full" aria-label="حالة القضية">
          <Strip>
            {views.map((code) => (
              <Toggle
                key={code}
                pressed={code === view}
                onChange={() => setFilters({ view: code, id: "" })}
              >
                {CASE_VIEWS[code]}
                {(code !== "closed" || archive) && counts && (
                  <b className="ms-2 tabular-nums">{formatNumber(counts.views[code])}</b>
                )}
              </Toggle>
            ))}
          </Strip>
        </fieldset>
        <PhoneFilters chosen={[kind, branchId]}>
          <FilterSelect
            label="النوع"
            value={kind}
            onChange={(event) => setFilters({ kind: event.target.value, id: "", view })}
          >
            <option value="">كل الأنواع</option>
            <LabelOptions labels={CASE_KIND_LABELS} />
          </FilterSelect>
          <BranchFilter
            value={branchId}
            onChange={(id) => setFilters({ branchId: id, id: "", view })}
          />
        </PhoneFilters>
        {kind && (
          <Button
            variant="secondary"
            className="max-w-full h-auto! min-h-11 whitespace-normal!"
            onClick={() => setFilters({ kind: "", id: "", view })}
          >
            <X aria-hidden className="size-4 shrink-0" />
            <span>
              <span className="sr-only">إزالة تصفية النوع </span>
              {CASE_KIND_LABELS[kind as Case["kind"]]}
            </span>
          </Button>
        )}
        {branchId && kind && (
          <Button
            variant="quiet"
            onClick={() => setFilters({ kind: "", branchId: "", id: "", view })}
          >
            إزالة الفلاتر
          </Button>
        )}
      </div>
      {ready && chosen !== undefined && isWide ? (
        <WorkColumns list={list}>
          <ChosenCase key={chosen} id={chosen} />
        </WorkColumns>
      ) : (
        list
      )}
      {reporting && (
        <ReportDialog
          onDone={(id) => router.push(`/cases/${id}`)}
          onClose={() => setReporting(false)}
        />
      )}
    </Page>
  );
}

const validId = (value: string) => /^[1-9]\d*$/.test(value) && Number(value) <= 2147483647;

/** نبقي مؤقت المهل في القائمة وحدها حتى لا نعيد رسم نموذج التحقيق أثناء الكتابة. */
function CasePicks({
  cases,
  chosen,
  hrefOf,
}: {
  cases: Case[];
  chosen: number | undefined;
  hrefOf: (id: number) => string;
}) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const timed = cases.some((item) => item.dueAt && item.stage !== "waiting");
  useEffect(() => {
    if (!timed) return;
    const timer = window.setInterval(tick, 30000);
    return () => window.clearInterval(timer);
  }, [timed]);
  return (
    <Picks label="القضايا">
      {cases.map((item) => {
        const late = isLate(item);
        const active = chosen === item.id;
        const owner = item.isMine
          ? "عندك"
          : item.ownerName
            ? `عند ${item.ownerName}`
            : "بلا مسؤول محدد";
        return (
          <Pick
            key={item.id}
            chosen={active}
            tone={toneOf(item)}
            href={hrefOf(item.id)}
            title={
              <span className="flex flex-wrap items-baseline justify-between gap-x-2 wrap-anywhere">
                {CASE_KIND_LABELS[item.kind]}
                <span className="text-xs tabular-nums">
                  <span className="sr-only">القضية </span>
                  <bdi dir="ltr">#{item.id}</bdi>
                </span>
              </span>
            }
            detail={
              <span className="mt-1 grid gap-1 wrap-anywhere">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {item.number && (
                    <bdi dir="ltr" className="font-semibold tabular-nums">
                      {item.number}
                    </bdi>
                  )}
                  <span>
                    {[item.branchName ?? "الإدارة العامة", !item.closedAt && owner]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="flex flex-wrap items-center justify-between gap-x-2">
                  <span
                    className={`inline-flex items-center gap-1 text-sm font-semibold ${late ? "text-bad over-blue:text-gold" : "text-ink over-blue:text-white"}`}
                  >
                    {item.dueAt && item.stage !== "waiting" && (
                      <Clock aria-hidden className="size-3.5 shrink-0" />
                    )}
                    {stateOf(item)}
                  </span>
                  {item.dueAt && item.stage !== "waiting" && (
                    <time dateTime={item.dueAt}>{formatMoment(item.dueAt)}</time>
                  )}
                </span>
              </span>
            }
          />
        );
      })}
    </Picks>
  );
}

const Totals = ({ counts: { views, late } }: { counts: CaseCounts }) => (
  <Headline
    value={formatNumber(openCases(views))}
    label="قضية مفتوحة"
    figures={[
      { label: "دورك فيها", value: formatNumber(views.mine) },
      { label: "تجاوزت مهلتها", value: formatNumber(late), isAlert: late > 0 },
    ]}
  />
);

/** القضية كاملة بجانب القائمة. صفحتها وحدها لمن يريد رابطها */
function ChosenCase({ id }: { id: number }) {
  const { query, item, enabled, scope, writing } = useCaseDetail(id);
  if (!enabled) return null;
  if (!item) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-xl">{CASE_KIND_LABELS[item.kind]}</h2>
        <Link prefetch={false} href={`/cases/${id}`} className={textLink}>
          القضية {id} وحدها
        </Link>
      </div>
      <CaseContent key={scope} item={item} writing={writing} isBesideList />
    </>
  );
}

const detailOf = (item: Case, withOwner: boolean): string =>
  [
    item.branchName ?? "الإدارة العامة",
    stateOf(item),
    withOwner && !item.closedAt && item.ownerName,
  ]
    .filter(Boolean)
    .join("، ");

export const CaseRows = ({ cases }: { cases: Case[] }) =>
  cases.length > 0 && (
    <Rows>
      {cases.map((item) => (
        <Row
          key={item.id}
          mark={<Dot tone={toneOf(item)} />}
          title={CASE_KIND_LABELS[item.kind]}
          detail={detailOf(item, true)}
          href={`/cases/${item.id}`}
        />
      ))}
    </Rows>
  );

/** مشكلة تتكرر في مكان واحد سببها غير سبب القضية الواحدة */
const RepeatedPanel = ({
  repeated,
  hrefOf,
}: {
  repeated: CaseCounts["repeated"];
  hrefOf: (branchId: number, kind: string) => string;
}) => (
  <Panel>
    <PanelTitle>أين تتكرر؟</PanelTitle>
    <Rows>
      {repeated.map(({ branchId, branchName, kind, count }) => (
        <Row
          key={`${branchId} ${kind}`}
          mark={<Dot tone="warn" />}
          title={`${CASE_KIND_LABELS[kind]}، ${branchName}`}
          detail={`${formatNumber(count)} في 30 يوماً`}
          href={hrefOf(branchId, kind)}
        />
      ))}
    </Rows>
  </Panel>
);
