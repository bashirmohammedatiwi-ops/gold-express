"use client";

import { DUE_KIND_LABELS, DUE_PLACE_LABELS, DUE_PLACES, type Due } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  Badge,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Table,
  Toggle,
  type Tone,
} from "@/components/ui";
import { amountText, formatMoment, formatNumber } from "@/lib/format";
import { duesQuery } from "@/lib/money-queries";
import { DueNumber } from "./due-number";

const TONES: Record<Due["place"], Tone> = {
  waiting: "warn",
  available: "brand",
  reserved: "neutral",
  held: "bad",
  paid: "good",
};

/** من أين جاء المستحق: كل شحنة وما قُبض عنها وأجرتها وصافيها، وأين مالها الآن */
export function DuesPanel({ merchantId }: { merchantId: number }) {
  const [place, setPlace] = useState("");
  const query = useInfiniteQuery({
    ...duesQuery(merchantId, { place }),
    placeholderData: keepPreviousData,
  });
  const dues = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Panel>
      <PanelTitle>شحناته وماله</PanelTitle>
      <div className="flex flex-wrap gap-2.5 px-5 pb-3">
        <Toggle pressed={place === ""} onChange={() => setPlace("")}>
          الكل
        </Toggle>
        {DUE_PLACES.map((code) => (
          <Toggle key={code} pressed={code === place} onChange={() => setPlace(code)}>
            {DUE_PLACE_LABELS[code]}
          </Toggle>
        ))}
      </div>
      {dues.length > 0 && (
        <Table head={["الشحنة", "المقبوض (د.ع)", "الأجرة", "الصافي له", "متى", "المال"]}>
          {dues.map((due) => (
            <tr key={due.id}>
              <td>
                <DueNumber due={due} />
                <span className="block text-xs text-muted">
                  {due.kind === "delivery" ? due.recipientName : DUE_KIND_LABELS[due.kind]}
                  {due.merchantName && ` من ${due.merchantName}`}
                </span>
              </td>
              <td className="tabular-nums">{amountText(due.cash)}</td>
              <td className="tabular-nums">{formatNumber(due.fee)}</td>
              <td className="font-semibold tabular-nums">
                <bdi dir="ltr">{amountText(due.amount)}</bdi>
              </td>
              <td className="whitespace-nowrap">{formatMoment(due.at)}</td>
              <td>
                <Badge tone={TONES[due.place]}>{DUE_PLACE_LABELS[due.place]}</Badge>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <ListState query={query} empty={dues.length === 0} emptyText="لا شحنات هنا." />
      <LoadMore query={query} />
    </Panel>
  );
}
