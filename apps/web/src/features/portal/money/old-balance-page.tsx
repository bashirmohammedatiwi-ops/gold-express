"use client";

import type { OwnOpeningPage } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Button, FormError, Headline, ListState, Panel } from "@/components/ui";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PortalPage } from "../shell/page";
import { oldBalanceOf } from "./old-balance";
import { OldStatement } from "./old-statement";
import { ownOpeningQuery } from "./queries";

export function OldBalancePage() {
  const query = useQuery(ownOpeningQuery);
  const page = query.data;
  const statement = page?.statement;
  const now = statement ? oldBalanceOf(statement) : 0;
  return (
    <PortalPage
      narrow
      title="رصيدك القديم"
      description={statement && `نُقل من ${statement.branchName}، ${formatDate(statement.openedAt)}`}
      back={{ href: "/money", label: "إلى المال" }}
      download={{ name: "my-money", filters: { kind: "opening" } }}
      header={
        statement && (
          <div className="pb-5">
            <Headline value={formatNumber(Math.abs(now))} label={now < 0 ? "عليك" : "لك"} />
          </div>
        )
      }
    >
      <Panel className="empty:hidden">
        <ListState
          query={query}
          empty={page !== undefined && !statement && page.requests.length === 0}
          emptyText="لا رصيد لك من النظام القديم."
        />
      </Panel>
      {page?.requests.map((request) => (
        <OldRequest key={request.id} request={request} />
      ))}
      {statement && <OldStatement statement={statement} />}
    </PortalPage>
  );
}

/** تصحيح ينقص حقه، أو طلب قديم وُجد. لا يدخل رصيده بلا موافقته */
function OldRequest({ request }: { request: OwnOpeningPage["requests"][number] }) {
  const save = useSave((agree: boolean) => send(`/opening/requests/${request.id}`, { agree }));
  const { amount, reason, shipment } = request;
  return (
    <Panel waiting className="grid gap-3 p-5">
      <h2 className="text-lg">
        {shipment
          ? `وجدنا طلباً لك من النظام القديم: ${shipment.oldNumber}`
          : `نريد أن ${(amount ?? 0) < 0 ? "ننقص من" : "نزيد على"} رصيدك القديم ${formatMoney(Math.abs(amount ?? 0))}`}
      </h2>
      <p>{reason}</p>
      {shipment && (
        <p className="font-semibold">
          مبلغه {formatMoney(shipment.cash)}
          {shipment.wasPaid && "، ونقول إنك قبضت ثمنه من قبل. إذا وافقت نوصله ولا ندفعه ثانية."}
        </p>
      )}
      <FormError error={save.error} />
      <div className="flex gap-2.5 *:flex-1 sm:*:flex-none">
        <Button busy={save.isPending} onClick={() => save.mutate(true)}>
          أوافق
        </Button>
        <Button variant="secondary" disabled={save.isPending} onClick={() => save.mutate(false)}>
          لا أوافق
        </Button>
      </div>
    </Panel>
  );
}
