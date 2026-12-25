"use client";

import { type Branch, can, type Overview } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { Button, ListState, Page, Panel, PanelTitle } from "@/components/ui";
import { DayTable } from "@/features/home/day-table";
import { DecisionList } from "@/features/home/decision-list";
import { useDecisions } from "@/features/home/decisions";
import { ShipmentSearch } from "@/features/shipments/shipment-search";
import { formatNumber } from "@/lib/format";
import { branchesQuery, overviewQuery, useMe } from "@/lib/queries";
import { BranchDialog } from "./branch-dialog";
import { BranchFigures } from "./branch-figures";
import { CourierTable } from "./courier-table";
import { StationList } from "./station-list";

/** لوحة فرع واحد. المدير يراها رئيسيته، والإدارة تفتحها من قائمة الفروع */
export function BranchBoard({ branchId, home = false }: { branchId: number; home?: boolean }) {
  const me = useMe();
  const query = useQuery(overviewQuery({ branchId }));
  const branch = useQuery(branchesQuery).data?.find((b) => b.id === branchId);
  const [editing, setEditing] = useState(false);
  const { data } = query;

  return (
    <Page
      hero
      title={home ? `أهلاً ${me.fullName.split(" ")[0]}` : (branch?.name ?? "الفرع")}
      {...(home ? {} : { back: { href: "/branches", label: "رجوع إلى الفروع" } })}
      description={branch && describe(branch, home)}
      actions={
        home ? (
          <ShipmentSearch onBrand />
        ) : (
          can(me, "branches.write") &&
          branch && (
            <Button variant="gold" onClick={() => setEditing(true)}>
              <Pencil aria-hidden className="size-4" />
              تعديل الفرع
            </Button>
          )
        )
      }
      header={data && <BranchFigures data={data} branchId={branchId} />}
    >
      {data ? (
        <BranchWork data={data} branchId={branchId} home={home} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {editing && branch && <BranchDialog branch={branch} onClose={() => setEditing(false)} />}
    </Page>
  );
}

const describe = (b: Branch, home: boolean) =>
  [
    home ? b.name : b.regionName,
    home ? null : b.managerName ? `المدير ${b.managerName}` : "بلا مدير",
    `${formatNumber(b.staffCount)} في الفريق`,
    b.isActive ? null : "متوقف",
  ]
    .filter(Boolean)
    .join("، ");

function BranchWork({ data, branchId, home }: { data: Overview; branchId: number; home: boolean }) {
  return (
    <>
      <div className="grid items-start gap-6 xl:grid-cols-[1.7fr_1fr]">
        <Panel>
          <PanelTitle>{home ? "تحتاج قرارك" : "ما يحتاج قراراً في الفرع"}</PanelTitle>
          <DecisionList items={useDecisions(data, branchId)} />
        </Panel>
        <DayTable data={data} />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[1.7fr_1fr]">
        <CourierTable branchId={branchId} />
        <StationList branchId={branchId} />
      </div>
    </>
  );
}
