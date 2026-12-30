"use client";

import {
  AMOUNT_KINDS,
  AMOUNT_REASONS,
  AMOUNT_STATUSES,
  AMOUNT_WAYS,
  type AmountRequest,
  type AmountStatus,
  backText,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Dot, type DotTone, More, Panel, PanelTitle } from "@/components/ui";
import { formatDeadline, formatMoment, formatNumber } from "@/lib/format";
import { useTicketScope } from "@/lib/ticket-scope";
import { shipmentAmountsQuery } from "@/lib/work-queries";
import { AskAmountDialog } from "./ask-amount-dialog";
import { CourierCode } from "./courier-code";
import { OwnerCode } from "./owner-code";

/** المبلغ الذي يطلبه الزبون، وأين وصلت موافقة التاجر عليه */
export function ShipmentAmountsPanel({
  number,
  withAsk = false,
}: {
  number: string;
  /** زر الطلب فيها. وصفحة الشحنة زرها «ماذا حدث؟» */
  withAsk?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const scope = useTicketScope();
  const base = shipmentAmountsQuery(number);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled: !!scope });
  const data = scope && query.isSuccess ? query.data : undefined;
  if (!data) return null;
  const { items, asks, confirms, givesCode } = data;
  const [last, ...past] = items;
  const isWaiting = last?.status === "waiting";
  const mayAsk = withAsk && asks && !asks.stopped && !isWaiting;
  if (!last && !mayAsk) return null;
  return (
    <Panel waiting={isWaiting}>
      <PanelTitle
        aside={
          mayAsk && (
            <Button variant="secondary" onClick={() => setAsking(true)}>
              طلب من الزبون
            </Button>
          )
        }
      >
        موافقة التاجر
      </PanelTitle>
      {last ? (
        <div className="grid gap-4 px-5 pb-5">
          <Request request={last} />
          {isWaiting && confirms && <OwnerCode id={last.id} />}
          {givesCode && <CourierCode number={number} />}
        </div>
      ) : (
        <p className="px-5 pb-5 text-muted">لم يطلب الزبون شيئاً غير المكتوب.</p>
      )}
      {past.length > 0 && (
        <div className="px-5 pb-3">
          <More label="ما سبقه">
            <ul className="divide-y divide-line">
              {past.map((request) => (
                <li key={request.id} className="py-3">
                  <Request request={request} />
                </li>
              ))}
            </ul>
          </More>
        </div>
      )}
      {asking && asks && (
        <AskAmountDialog number={number} current={asks.current} onClose={() => setAsking(false)} />
      )}
    </Panel>
  );
}

const TONES: Record<AmountStatus, DotTone> = {
  waiting: "warn",
  approved: "good",
  refused: "bad",
  expired: "bad",
  replaced: "none",
  dropped: "none",
};

function Request({ request }: { request: AmountRequest }) {
  const { before, after, kind, back, reason, note, askedByName, askedAt, status } = request;
  return (
    <div className="flex gap-3.5">
      <span className="pt-2.5">
        <Dot tone={TONES[status]} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        {after === null || before === null ? (
          <p className="text-muted">يظهر المبلغ بعد عدّ نقد المندوب.</p>
        ) : (
          <p className="text-lg">
            <b className="tabular-nums">{formatNumber(after)}</b>{" "}
            {after !== before && (
              <span className="text-base text-muted tabular-nums">بدل {formatNumber(before)}</span>
            )}
          </p>
        )}
        {back && (
          <p className="wrap-anywhere">
            {AMOUNT_KINDS[kind]}، ويرجع {backText(back)}
          </p>
        )}
        <p className="font-semibold">{answerOf(request)}</p>
        {(reason || note) && (
          <p className="text-sm wrap-anywhere">
            {[reason && AMOUNT_REASONS[reason], note].filter(Boolean).join("، ")}
          </p>
        )}
        <p className="text-sm text-muted">
          طلبه {askedByName}، {formatMoment(askedAt)}
        </p>
      </div>
    </div>
  );
}

function answerOf({ status, way, answeredByName, answeredAt, dueAt }: AmountRequest): string {
  if (status === "waiting") {
    return [AMOUNT_STATUSES.waiting, dueAt && formatDeadline(dueAt, "انتهت المهلة منذ")]
      .filter(Boolean)
      .join("، ");
  }
  const said = way ? `${AMOUNT_STATUSES[status]} ${AMOUNT_WAYS[way]}` : AMOUNT_STATUSES[status];
  return [said, answeredByName, answeredAt && formatMoment(answeredAt)].filter(Boolean).join("، ");
}
