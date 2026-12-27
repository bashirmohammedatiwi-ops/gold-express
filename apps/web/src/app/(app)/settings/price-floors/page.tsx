"use client";

import { can, GOVERNORATES, type PriceFloor } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, ListState, Notice, Panel, PanelTitle, Table } from "@/components/ui";
import { DestinationGrid, EditableCell, zoneLabel } from "@/features/prices/destination-grid";
import { FloorDialog, type FloorTarget } from "@/features/prices/floor-dialog";
import { FloorRequestsPanel } from "@/features/prices/floor-requests-panel";
import { formatMoney, formatNumber } from "@/lib/format";
import { branchesQuery, priceFloorsQuery, useMe } from "@/lib/queries";

export default function PriceFloorsPage() {
  const canWrite = can(useMe(), "prices.write");
  const query = useQuery(priceFloorsQuery);
  const branches = useQuery(branchesQuery).data ?? [];
  const [editing, setEditing] = useState<FloorTarget>();
  const floors = query.data ?? [];
  const floorOf = (to: Pick<PriceFloor, "governorate" | "isCenter">) =>
    floors.find(
      (floor) =>
        floor.originBranchId === null &&
        floor.governorate === to.governorate &&
        floor.isCenter === to.isCenter,
    )?.minFee;
  const returnFloor = floors.find((floor) => floor.kind === "return")?.minFee;
  const fromOneBranch = floors.filter((floor) => floor.originBranchId !== null);

  if (!query.data) {
    return (
      <Panel>
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    );
  }
  return (
    <>
      <FloorRequestsPanel />
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelTitle>أقل سعر توصيل، من كل الفروع (د.ع)</PanelTitle>
          <DestinationGrid
            cell={(to, label) => {
              const minFee = floorOf(to);
              const target = { kind: "delivery" as const, ...to, originBranchId: null, minFee };
              return (
                <EditableCell
                  label={`أقل سعر ${label}`}
                  onEdit={canWrite ? () => setEditing(target) : undefined}
                >
                  {minFee === undefined ? (
                    <span className="text-xs text-muted">بلا حد</span>
                  ) : (
                    <span className="font-semibold tabular-nums">{formatNumber(minFee)}</span>
                  )}
                </EditableCell>
              );
            }}
          />
        </Panel>
        <div className="flex min-w-0 flex-col gap-4.5">
          <Notice tone="brand">
            <b className="block text-lg">من يوافق؟</b>
            مدير الفرع يوافق على السعر المتفق عليه إذا كانت كل أسطره بهذا الحد أو أعلى. ما نزل عنه،
            وما لم تحدد له حداً، يحتاج موافقة الإدارة العامة. رفع الحد لا يغير اتفاقاً سارياً، بل يظهر
            في قائمة «تحت الحد».
          </Notice>
          {fromOneBranch.length > 0 && (
            <Panel>
              <PanelTitle>حدود خاصة بفرع الإرسال (د.ع)</PanelTitle>
              <Table head={["من فرع", "إلى", "الموقع", "أقل سعر"]}>
                {fromOneBranch.map(
                  ({ originBranchId, governorate, isCenter, minFee }) =>
                    governorate !== null &&
                    isCenter !== null && (
                      <tr key={`${originBranchId}:${governorate}:${isCenter}`}>
                        <td className="font-semibold">
                          {branches.find((b) => b.id === originBranchId)?.name}
                        </td>
                        <td>{GOVERNORATES[governorate]}</td>
                        <td>{zoneLabel(isCenter)}</td>
                        <td className="font-semibold tabular-nums">{formatNumber(minFee)}</td>
                      </tr>
                    ),
                )}
              </Table>
            </Panel>
          )}
          <Panel>
            <PanelTitle
              aside={
                canWrite && (
                  <Button
                    variant="secondary"
                    onClick={() => setEditing({ kind: "return", minFee: returnFloor })}
                  >
                    تغيير
                  </Button>
                )
              }
            >
              أقل أجرة للراجع
            </PanelTitle>
            <p className="p-5">
              {returnFloor === undefined ? (
                <span className="text-muted">بلا حد</span>
              ) : (
                <b className="figure">{formatMoney(returnFloor)}</b>
              )}
            </p>
          </Panel>
        </div>
      </div>
      {editing && <FloorDialog target={editing} onClose={() => setEditing(undefined)} />}
    </>
  );
}
