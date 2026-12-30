"use client";

import { counted, OWN_METHOD_LABELS, OWN_PAYOUT_LABELS, type OwnPayout } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, Lines, ListState, Notice, Panel, Ticket } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { ProblemDialog } from "../help/problem-dialog";
import { useMember } from "../queries";
import { PortalPage } from "../shell/page";
import { DueRows } from "./due-rows";
import { ownPayoutQuery } from "./queries";

/** كشف واحد: كيف صار الصافي، ثم طلباته واحداً واحداً */
export function OnePayout({ id }: { id: number }) {
  const query = useQuery(ownPayoutQuery(id));
  const payout = query.data;
  const [isAsking, setAsking] = useState(false);
  const { isPartner } = useMember();
  return (
    <PortalPage
      title={`كشف ${id}`}
      description={
        payout && `${OWN_PAYOUT_LABELS[payout.status]}، ${formatMoment(payout.paidAt ?? payout.at)}`
      }
      back={{ href: "/money", label: "إلى المال" }}
      download={{ name: "my-payout", filters: { id } }}
      actions={
        payout && (
          <Button variant="secondary" onClick={() => setAsking(true)}>
            اسأل عن هذا الكشف
          </Button>
        )
      }
    >
      {payout ? (
        <Sums payout={payout} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {payout && (
        <DueRows
          filter={{ payoutId: id }}
          // للشريك سطران عن الطلب الواحد: مال تاجره وعمولته
          title={counted(payout.lineCount, isPartner ? "line" : "request")}
          asks
        />
      )}
      {isAsking && (
        <ProblemDialog
          title={`سؤال عن كشف ${id}`}
          kinds={["payout"]}
          payoutId={id}
          onClose={() => setAsking(false)}
        />
      )}
    </PortalPage>
  );
}

function Sums({ payout }: { payout: OwnPayout }) {
  const { cash, fee, amount, reason, method, askedByName, receiverName } = payout;
  // تعويض، أو أجرة أعدناها، أو سلفة سُددت منه
  const other = amount - (cash - fee);
  return (
    <Ticket>
      <div className="max-w-xl">
        <Lines
          items={[
            ["دفع زبائنك", formatNumber(cash)],
            ["أجرة التوصيل", formatNumber(fee)],
            ...(other === 0
              ? []
              : [["غيرها، بأسبابها تحت", <bdi key="other">{formatNumber(other)}</bdi>] as const]),
            [
              <b key="net" className="text-ink">
                الصافي لك
              </b>,
              <span key="amount" className="figure text-2xl">
                {formatNumber(amount)}
              </span>,
            ],
          ]}
        />
        {reason && (
          <div className="mt-3">
            <Notice tone="bad">{reason}</Notice>
          </div>
        )}
        <p className="mt-2 text-muted">
          {[
            OWN_METHOD_LABELS[method],
            askedByName && `طلبه ${askedByName}`,
            receiverName && `استلمه ${receiverName}`,
          ]
            .filter(Boolean)
            .join("، ")}
        </p>
      </div>
    </Ticket>
  );
}
