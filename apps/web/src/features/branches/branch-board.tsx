"use client";

import {
  type Branch,
  branchStateLabel,
  can,
  isPlainlyWorking,
  newSystemOnly,
  type Overview,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Route } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { Badge, Button, ButtonLink, ListState, Notice, Panel, PanelTitle } from "@/components/ui";
import { DayTable } from "@/features/home/day-table";
import { DecisionList } from "@/features/home/decision-list";
import { formatDay, formatNumber } from "@/lib/format";
import { branchesQuery, overviewQuery, useMe } from "@/lib/queries";
import { useBranchDecisions } from "./branch-decisions";
import { BranchDialog } from "./branch-dialog";
import { BranchHeadline } from "./branch-headline";
import { CouriersPanel } from "./couriers-panel";
import { DaySteps } from "./day-steps";
import { StationList } from "./station-list";

/** يوم الفرع. المدير يراه رئيسيته، والإدارة تفتح الصفحة نفسها من قائمة الفروع */
export function BranchBoard({ branchId, home = false }: { branchId: number; home?: boolean }) {
  const me = useMe();
  const query = useQuery(overviewQuery({ branchId }));
  const branch = useQuery(branchesQuery).data?.find((b) => b.id === branchId);
  const [editing, setEditing] = useState(false);
  const { data } = query;

  return (
    <Page
      title={branch ? `يوم ${branch.name}` : "يوم الفرع"}
      {...(home ? {} : { back: { href: "/branches", label: "رجوع إلى الفروع" } })}
      description={home ? formatDay(new Date()) : branch && describe(branch)}
      download={{ name: "overview", filters: { branchId } }}
      actions={
        !home && (
          <>
            {can(me, "branches.write") && branch && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil aria-hidden className="size-4" />
                تعديل الفرع
              </Button>
            )}
            <ButtonLink href={`/dispatch?branchId=${branchId}`}>
              <Route aria-hidden className="size-4" />
              التوزيع
            </ButtonLink>
          </>
        )
      }
      header={
        data && (
          <>
            <BranchHeadline data={data} branchId={branchId} />
            <DaySteps branchId={branchId} flow={data.flow} />
          </>
        )
      }
    >
      {data ? (
        <BranchDay data={data} branchId={branchId} home={home} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {editing && branch && <BranchDialog branch={branch} onClose={() => setEditing(false)} />}
    </Page>
  );
}

const describe = (b: Branch) =>
  [
    b.regionName,
    b.managerName ? `المدير ${b.managerName}` : "بلا مدير",
    `${formatNumber(b.staffCount)} في الفريق`,
    isPlainlyWorking(b) ? null : branchStateLabel(b),
  ]
    .filter(Boolean)
    .join("، ");

function BranchDay({ data, branchId, home }: { data: Overview; branchId: number; home: boolean }) {
  const decisions = useBranchDecisions(data, branchId);
  const partial = newSystemOnly(data.twoSystems);
  return (
    <>
      {partial && <Notice tone="neutral">{partial}.</Notice>}
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.7fr_1fr]">
        <Panel>
          <PanelTitle
            aside={
              decisions.length > 0 && <Badge tone="warn">{formatNumber(decisions.length)}</Badge>
            }
          >
            {home ? "تحتاج قرارك" : "ما ينتظر قراراً في الفرع"}
          </PanelTitle>
          <DecisionList items={decisions} withGold />
        </Panel>
        <CouriersPanel branchId={branchId} />
      </div>
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.7fr_1fr]">
        <DayTable data={data} />
        <StationList branchId={branchId} />
      </div>
    </>
  );
}
