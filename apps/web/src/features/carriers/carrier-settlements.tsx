"use client";

import { CARRIER_PAY_WAYS, type CarrierSettlement } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ButtonLink, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";
import { carrierSettlementsQuery } from "@/lib/carrier-queries";
import { formatMoment } from "@/lib/format";
import { netText } from "./carrier-words";

const howOf = ({ way, reference, payoutId }: CarrierSettlement): string => {
  if (payoutId !== null) return "بدفعة";
  if (way === null) return "بلا مبلغ";
  return [CARRIER_PAY_WAYS[way], reference].filter(Boolean).join(" ");
};

/** ما سُوّي من قبل. بلا تسوية سابقة لا تظهر البطاقة */
export function CarrierSettlements({ id }: { id: number }) {
  const items = useQuery(carrierSettlementsQuery(id)).data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Panel>
      <PanelTitle
        aside={<DownloadButton name="carrier-settlements" filters={{ id }} label="تنزيلها" />}
      >
        التسويات السابقة
      </PanelTitle>
      <Rows>
        {items.map((one) => (
          <Row
            key={one.id}
            title={`${one.id}: ${netText(one.theyOwe - one.weOwe)}`}
            detail={`${howOf(one)}، ${one.byName}، ${formatMoment(one.at)}`}
            aside={one.payoutId !== null && <ButtonLink href="/payouts">الدفعة</ButtonLink>}
          />
        ))}
      </Rows>
    </Panel>
  );
}
