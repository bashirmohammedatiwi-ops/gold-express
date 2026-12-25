"use client";

import { can, type FloorRequest, GOVERNORATES } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { formatMoney, formatNumber } from "@/lib/format";
import { floorRequestsQuery, useMe } from "@/lib/queries";
import { zoneLabel } from "./destination-grid";
import { RequestsPanel } from "./requests-panel";

const nameOf = ({ governorate, isCenter, originBranchName }: FloorRequest) =>
  governorate === null || isCenter === null
    ? "أجرة الراجع"
    : `${GOVERNORATES[governorate]}، ${zoneLabel(isCenter)}، من ${originBranchName ?? "كل الفروع"}`;

/** إنزال أقل سعر لا يسري حتى يوافق عليه شخص ثانٍ */
export function FloorRequestsPanel() {
  return (
    <RequestsPanel
      title="إنزال الحد ينتظر موافقة شخص ثانٍ (د.ع)"
      path="/floor-requests"
      subject="الحد"
      effect="بعد الموافقة يكفي مدير الفرع للموافقة على أي سعر عند هذا الحد أو أعلى."
      canDecide={can(useMe(), "prices.write")}
      requests={(useQuery(floorRequestsQuery).data ?? []).map((request) => ({
        ...request,
        name: nameOf(request),
        amount: request.minFee,
        detail:
          request.currentFee === null ? "بلا حد الآن" : `الآن ${formatNumber(request.currentFee)}`,
        description: `${nameOf(request)}، ${formatMoney(request.minFee)}`,
      }))}
    />
  );
}
