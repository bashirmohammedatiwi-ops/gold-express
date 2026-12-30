"use client";

import { can, onlyReads } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button, More, Panel, PanelTitle } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { shipmentChangesQuery } from "@/lib/work-queries";
import { AskChangeDialog } from "./ask-change-dialog";
import { ChangeCard, ChangeCards, isOpenChange } from "./change-card";

/** ما طُلب تغييره في شحنة واحدة، وما ينتظر التأكيد منه أولاً */
export function ShipmentChangesPanel({
  number,
  withAsk = false,
}: {
  number: string;
  /** زر الطلب فيها. وصفحة الشحنة زرها «ماذا حدث؟» */
  withAsk?: boolean;
}) {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && can(me, "shipments.read");
  const asks = !onlyReads(me) && can(me, "shipments.follow_up") && withAsk;
  const [asking, setAsking] = useState(false);
  const base = shipmentChangesQuery(number);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  const data = enabled && query.isSuccess ? query.data : undefined;
  if (!data || (data.items.length === 0 && !asks)) return null;
  const open = data.items.filter(isOpenChange);
  const past = data.items.filter((change) => !isOpenChange(change));
  return (
    <Panel waiting={open.length > 0}>
      <PanelTitle
        aside={
          asks && (
            <Button variant="secondary" onClick={() => setAsking(true)}>
              طلب تغيير
            </Button>
          )
        }
      >
        طلبات التغيير
      </PanelTitle>
      {open.length > 0 && (
        <ChangeCards label="لم تنتهِ">
          {open.map((change) => (
            <ChangeCard key={change.id} change={change} />
          ))}
        </ChangeCards>
      )}
      {open.length === 0 && <p className="px-5 pb-5 text-muted">لا تغيير ينتظر شيئاً.</p>}
      {past.length > 0 && (
        <div className="px-5 pb-3">
          <More label="ما سبقها">
            <ul className="divide-y divide-line">
              {past.map((change) => (
                <ChangeCard key={change.id} change={change} />
              ))}
            </ul>
          </More>
        </div>
      )}
      {asks && asking && (
        <AskChangeDialog number={number} changes={data} onClose={() => setAsking(false)} />
      )}
    </Panel>
  );
}
