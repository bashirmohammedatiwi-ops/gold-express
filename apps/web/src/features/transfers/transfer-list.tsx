"use client";

import {
  TRANSFER_KIND_LABELS,
  TRANSFER_STATUS_LABELS,
  type Transfer,
  type TransferAction,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  Badge,
  Dot,
  type DotTone,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { transfersQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";

const WAITS: [TransferAction, string][] = [
  ["receive", "عدّه واستلمه"],
  ["witness", "ننتظر شهادتك"],
  ["accept", "اشهد على الفرق"],
  ["send", "جاهز للإرسال"],
  ["pack", "اختم الكيس"],
  ["count", "ينتظر عدّك"],
];
/** ما ينتظره النقل من هذا المستخدم، إن كان ينتظره */
export const waitsFor = ({ actions }: Pick<Transfer, "actions">): string | undefined =>
  WAITS.find(([action]) => actions.includes(action))?.[1];

function toneOf({ status, isLate }: Transfer): DotTone {
  if (isLate) return "bad";
  if (status === "received") return "good";
  return status === "cancelled" ? "none" : "warn";
}

function detailOf({ createdAt, sentAt, receivedAt, ...transfer }: Transfer): string {
  const { senderName, carrierName, receiverName } = transfer;
  if (receivedAt) return `استلمه ${receiverName}، ${formatMoment(receivedAt)}`;
  if (sentAt)
    return `أرسله ${senderName}، ${formatMoment(sentAt)}${carrierName ? `، مع ${carrierName}` : ""}`;
  return `${TRANSFER_STATUS_LABELS[transfer.status]}، ${formatMoment(createdAt)}`;
}

export function TransferList({
  title,
  filters,
  emptyText,
  hidden = [],
}: {
  title: string;
  filters: Record<string, string | number>;
  /** بدونه لا تظهر البطاقة حتى يكون فيها شيء */
  emptyText?: string;
  /** المفتوح في أعلى الشاشة لا يتكرر في القائمة */
  hidden?: number[];
}) {
  const reader = useMoneyReader();
  const query = useInfiniteQuery({
    ...transfersQuery(filters, reader),
    enabled: !!reader.scope,
    gcTime: 0,
  });
  const transfers = (query.isSuccess ? query.data.pages.flatMap((page) => page.items) : []).filter(
    ({ id }) => !hidden.includes(id),
  );
  if (emptyText === undefined && transfers.length === 0 && !query.error) return null;
  return (
    <Panel>
      <PanelTitle>{title}</PanelTitle>
      <Rows>
        {transfers.map((transfer) => {
          const waiting = waitsFor(transfer);
          return (
            <Row
              key={transfer.id}
              href={`/remit/${transfer.id}`}
              mark={<Dot tone={toneOf(transfer)} />}
              title={`${TRANSFER_KIND_LABELS[transfer.kind]}، ${transfer.branchName}`}
              detail={detailOf(transfer)}
              aside={
                <span className="flex items-center gap-3">
                  {waiting && <Badge tone="warn">{waiting}</Badge>}
                  <b className="tabular-nums">
                    {transfer.sent === null ? "" : formatNumber(transfer.sent)}
                  </b>
                </span>
              }
            />
          );
        })}
      </Rows>
      <ListState
        query={{ ...query, data: query.isSuccess ? query.data : undefined }}
        empty={transfers.length === 0}
        emptyText={emptyText ?? ""}
      />
      {query.isSuccess && <LoadMore query={query} />}
    </Panel>
  );
}
