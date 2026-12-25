"use client";

import { can, GOVERNORATES, type PriceRequest } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { DecisionDialog } from "@/components/decision-dialog";
import { Button, Panel, PanelTitle, Table } from "@/components/ui";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { priceRequestsQuery, useMe } from "@/lib/queries";
import { zoneLabel } from "./destination-grid";

const nameOf = ({ priceListName, governorate, isCenter, originBranchName }: PriceRequest) =>
  `${priceListName}: ${GOVERNORATES[governorate]}، ${zoneLabel(isCenter)}، من ${originBranchName ?? "كل الفروع"}`;

/** أسعار تحت الحد في قوائم عليها تجار. لا تسري حتى يوافق عليها شخص ثانٍ */
export function PriceRequestsPanel() {
  const canDecide = can(useMe(), "prices.write");
  const requests = useQuery(priceRequestsQuery).data ?? [];
  const [open, setOpen] = useState<{ request: PriceRequest; approve: boolean }>();
  if (requests.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>أسعار تحت الحد تنتظر موافقة شخص ثانٍ (د.ع)</PanelTitle>
      <Table head={["السعر", "الوجهة", "يسري من", "طلبه", ...(canDecide ? ["القرار"] : [])]}>
        {requests.map((request) => (
          <tr key={request.id}>
            <td className="font-semibold tabular-nums">{formatNumber(request.fee)}</td>
            <td>{nameOf(request)}</td>
            <td>{formatDate(request.effectiveFrom)}</td>
            <td>{request.preparedByName}</td>
            {canDecide && (
              <td className="py-1.5!">
                <div className="flex gap-2">
                  {!request.isMine && (
                    <Button onClick={() => setOpen({ request, approve: true })}>موافقة</Button>
                  )}
                  <Button variant="secondary" onClick={() => setOpen({ request, approve: false })}>
                    {request.isMine ? "سحب" : "رفض"}
                  </Button>
                </div>
              </td>
            )}
          </tr>
        ))}
      </Table>
      {open && (
        <DecisionDialog
          path={`/price-requests/${open.request.id}/decision`}
          subject="السعر"
          description={`${nameOf(open.request)}، ${formatMoney(open.request.fee)}`}
          effect="يسري على الشحنات الجديدة لكل تاجر على هذه القائمة."
          approve={open.approve}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Panel>
  );
}
