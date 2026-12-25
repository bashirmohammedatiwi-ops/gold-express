"use client";

import { can, GOVERNORATES, type PriceRequest } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { formatDate, formatMoney } from "@/lib/format";
import { priceRequestsQuery, useMe } from "@/lib/queries";
import { zoneLabel } from "./destination-grid";
import { RequestsPanel } from "./requests-panel";

const nameOf = ({ priceListName, governorate, isCenter, originBranchName }: PriceRequest) =>
  `${priceListName}: ${GOVERNORATES[governorate]}، ${zoneLabel(isCenter)}، من ${originBranchName ?? "كل الفروع"}`;

/** أسعار تحت الحد في قوائم عليها تجار. لا تسري حتى يوافق عليها شخص ثانٍ */
export function PriceRequestsPanel() {
  return (
    <RequestsPanel
      title="أسعار تحت الحد تنتظر موافقة شخص ثانٍ (د.ع)"
      path="/price-requests"
      subject="السعر"
      effect="يسري على الشحنات الجديدة لكل تاجر على هذه القائمة."
      canDecide={can(useMe(), "prices.write")}
      requests={(useQuery(priceRequestsQuery).data ?? []).map((request) => ({
        ...request,
        name: nameOf(request),
        amount: request.fee,
        detail: `يسري من ${formatDate(request.effectiveFrom)}`,
        description: `${nameOf(request)}، ${formatMoney(request.fee)}`,
      }))}
    />
  );
}
