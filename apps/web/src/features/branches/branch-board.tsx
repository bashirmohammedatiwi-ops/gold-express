"use client";

import {
  type Branch,
  branchStateLabel,
  can,
  isPlainlyWorking,
  newSystemOnly,
  type Overview,
  todayProgress,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Route } from "lucide-react";
import { Page } from "@/components/page";
import { ButtonLink, ListState, More, Notice, Panel, PanelTitle } from "@/components/ui";
import { WaitingReports } from "@/features/couriers/courier-reports";
import { DayTable } from "@/features/home/day-table";
import { lostConnection, newHealth, OfflineDecisions } from "@/features/home/decision-health";
import { DecisionList } from "@/features/home/decision-list";
import { WeekChart } from "@/features/home/week-chart";
import { formatDay, formatNumber } from "@/lib/format";
import { branchesQuery, overviewQuery, useMe } from "@/lib/queries";
import { useBranchDecisions } from "./branch-decisions";
import { BranchHeadline } from "./branch-headline";
import { CouriersPanel } from "./couriers-panel";
import { DaySteps } from "./day-steps";
import { OpeningPanel } from "./opening-panel";
import { StationList } from "./station-list";

/** يوم الفرع. المدير يراه رئيسيته، والإدارة تفتح الصفحة نفسها من قائمة الفروع */
export function BranchBoard({ branchId, home = false }: { branchId: number; home?: boolean }) {
  const me = useMe();
  const query = useQuery(overviewQuery({ branchId }));
  const mayBrowse = can(me, "branches.read");
  const list = useQuery({ ...branchesQuery, enabled: mayBrowse });
  const branch =
    mayBrowse && !list.isError && !query.isError
      ? list.data?.find((b) => b.id === branchId)
      : undefined;
  const offline = lostConnection(query.error);
  const data = query.isError && !offline ? undefined : query.data;
  const progress = data ? todayProgress(data.flow) : null;
  /** لم يبدأ: يومه أصفار، وما يهم هو ما ينقصه */
  const isWaiting = branch?.stage === "not_started" && branch.isActive;

  return (
    <Page
      title={branch ? `يوم ${branch.name}` : "يوم الفرع"}
      {...(home ? {} : { back: { href: "/branches", label: "رجوع إلى الفروع" } })}
      description={home ? formatDay(new Date()) : branch && describe(branch)}
      {...(data && !offline && { download: { name: "overview", filters: { branchId } } })}
      actions={
        !home &&
        !query.isError && (
          <>
            {can(me, "branches.write") && branch && (
              <ButtonLink href={`/branches/${branchId}/edit`}>
                <Pencil aria-hidden className="size-4" />
                تعديل الفرع
              </ButtonLink>
            )}
            {can(me, "couriers.supervise") && (
              <ButtonLink href={`/dispatch?branchId=${branchId}`}>
                <Route aria-hidden className="size-4" />
                التوزيع
              </ButtonLink>
            )}
          </>
        )
      }
      header={
        data &&
        !isWaiting && (
          <>
            <BranchHeadline data={data} branchId={branchId} />
            {progress !== null && (
              <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full bg-gold"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
            )}
          </>
        )
      }
    >
      {(isWaiting || (!mayBrowse && me.branchId === branchId)) && !query.isError && (
        <WaitingReports branchId={branchId} />
      )}
      {isWaiting && !query.isError ? (
        <div className="grid items-start gap-4.5 xl:grid-cols-[1.3fr_1fr]">
          <OpeningPanel branch={branch} />
          <StationList branchId={branchId} />
        </div>
      ) : data ? (
        offline ? (
          <>
            <OfflineDecisions />
            <DayTable data={data} title="اليوم" />
          </>
        ) : (
          <BranchDay data={data} branchId={branchId} />
        )
      ) : (
        <Panel>
          <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
        </Panel>
      )}
    </Page>
  );
}

const describe = (b: Branch) =>
  [
    b.regionName,
    b.managerName ? `المدير ${b.managerName}` : "بلا مدير",
    `الموظفون ${formatNumber(b.staffCount)}`,
    isPlainlyWorking(b) ? null : branchStateLabel(b),
  ]
    .filter(Boolean)
    .join("، ");

/** الآن: ثلاثة أمور على الأكثر. ثم اليوم: خطواته وأرقامه. وما يُراجع عند الحاجة مطوي */
function BranchDay({ data, branchId }: { data: Overview; branchId: number }) {
  const mayBrowse = can(useMe(), "branches.read");
  const health = newHealth();
  const decisions = useBranchDecisions(health, data, branchId);
  const partial = newSystemOnly(data.twoSystems);
  return (
    <>
      {partial && <Notice tone="neutral">{partial}.</Notice>}
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.3fr_1fr]">
        <Panel>
          <PanelTitle>الآن</PanelTitle>
          <DecisionList health={health} items={decisions} />
        </Panel>
        <DayTable data={data} title="اليوم">
          {mayBrowse && (
            <div className="px-2 pt-3 pb-4">
              <DaySteps branchId={branchId} flow={data.flow} />
            </div>
          )}
        </DayTable>
      </div>
      {mayBrowse && (
        <More lazy label="المندوبون والمحطات">
          <div className="grid items-start gap-4.5 xl:grid-cols-[1.3fr_1fr]">
            <CouriersPanel branchId={branchId} />
            <StationList branchId={branchId} />
          </div>
        </More>
      )}
      <WeekChart week={data.week} isToday place={{ branchId }} />
    </>
  );
}
