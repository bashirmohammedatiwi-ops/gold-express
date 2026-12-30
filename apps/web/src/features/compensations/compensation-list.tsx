"use client";

import {
  COMPENSATION_REASONS,
  COMPENSATION_STATUSES,
  COMPENSATION_VIEWS,
  type Compensation,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { PhotoStrip } from "@/components/photo-strip";
import {
  ButtonLink,
  type DotTone,
  Headline,
  ListState,
  LoadMore,
  Panel,
  Pick,
  Picks,
  Strip,
  Toggle,
  WorkColumns,
} from "@/components/ui";
import { useCaseDetail } from "@/features/cases/use-case-detail";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { useChosen } from "@/lib/use-chosen";
import { useIsWide } from "@/lib/use-is-wide";
import { compensationsQuery } from "@/lib/work-queries";
import { CompensationWork } from "./compensation-work";

const VIEWS = {
  waiting: { label: "تنتظر الموافقة", empty: "لا تعويض ينتظر الموافقة." },
  answer: { label: "تنتظر جواب التاجر", empty: "لا ننتظر جواب تاجر." },
  done: { label: "انتهت", empty: "لم ينته أي تعويض بعد." },
};

/** تعويضات التجار من الاقتراح إلى مستحقهم. المختار يُقرر بجانب القائمة، وعلى الهاتف في قضيته */
export function CompensationList() {
  const isWide = useIsWide();
  const [filters, setFilters] = useFilters("view", "branchId", "id");
  const view = COMPENSATION_VIEWS.find((code) => code === filters.view) ?? "waiting";
  const shown = { view, branchId: filters.branchId };
  const query = useInfiniteQuery({
    ...compensationsQuery(shown),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const chosen = useChosen({
    asked: Number(filters.id) || undefined,
    list: JSON.stringify(shown),
    first: query.isPlaceholderData ? undefined : items[0]?.caseId,
  });
  const list = (
    <Panel>
      {items.length > 0 && (
        <Picks label="التعويضات">
          {items.map((item) => (
            <Pick
              key={item.id}
              tone={toneOf(item)}
              title={item.merchantName}
              detail={`${COMPENSATION_REASONS[item.reason]}، ${item.branchName}، ${stateOf(item)}`}
              aside={item.amount === null ? "بلا مبلغ" : formatNumber(item.amount)}
              chosen={isWide && item.caseId === chosen}
              href={
                isWide
                  ? queryString({ ...filters, view, id: item.caseId })
                  : `/cases/${item.caseId}`
              }
            />
          ))}
        </Picks>
      )}
      <ListState query={query} empty={items.length === 0} emptyText={VIEWS[view].empty} />
      <LoadMore query={query} />
    </Panel>
  );
  return (
    <Page
      title="التعويضات"
      download={{ name: "compensations", filters: shown }}
      header={
        query.data && (
          <Headline
            value={`${formatNumber(items.length)}${query.hasNextPage ? "+" : ""}`}
            label={VIEWS[view].label}
            figures={
              query.hasNextPage
                ? []
                : [{ label: "مجموعها (د.ع)", value: formatNumber(totalOf(items)) }]
            }
          />
        )
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <Strip>
          {COMPENSATION_VIEWS.map((code) => (
            <Toggle
              key={code}
              pressed={code === view}
              onChange={() => setFilters({ view: code, id: "" })}
            >
              {VIEWS[code].label}
            </Toggle>
          ))}
        </Strip>
        <BranchFilter
          value={filters.branchId}
          onChange={(branchId) => setFilters({ branchId, id: "" })}
        />
      </div>
      {isWide && chosen !== undefined ? (
        <WorkColumns list={list}>
          <InItsCase key={chosen} caseId={chosen} />
        </WorkColumns>
      ) : (
        list
      )}
    </Page>
  );
}

/** التعويض مع ما كُتب في قضيته وصورها، فلا يُوافق عليه بلا دليله */
function InItsCase({ caseId }: { caseId: number }) {
  const { query, item, enabled, scope } = useCaseDetail(caseId);
  if (!enabled)
    return (
      <Panel>
        <p role="alert" className="p-5">
          لا تتوفر صلاحية عرض أدلة القضية.
        </p>
      </Panel>
    );
  if (!item) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <>
      <Panel className="flex flex-col items-start gap-4 bg-sand! p-5">
        <p className="wrap-anywhere">{item.note}</p>
        <PhotoStrip photos={item.photos} />
        <ButtonLink href={`/cases/${caseId}`}>افتح القضية وأدلتها</ButtonLink>
      </Panel>
      {item.compensations.map((compensation) => (
        <CompensationWork
          key={JSON.stringify([scope, compensation.id])}
          compensation={compensation}
        />
      ))}
    </>
  );
}

const totalOf = (items: Compensation[]): number =>
  items.reduce((sum, { amount }) => sum + (amount ?? 0), 0);

function toneOf({ status }: Compensation): DotTone {
  if (status === "paid") return "good";
  return status === "rejected" || status === "taken_back" ? "none" : "warn";
}

function stateOf({ status, payBy, paidAt, proposedAt, steps }: Compensation): string {
  if (steps.includes("approve")) return "تنتظر موافقتك";
  if (status === "approved" && payBy) return `تدخل مستحقه ${formatMoment(payBy)}`;
  return `${COMPENSATION_STATUSES[status]}، ${formatMoment(paidAt ?? proposedAt)}`;
}
