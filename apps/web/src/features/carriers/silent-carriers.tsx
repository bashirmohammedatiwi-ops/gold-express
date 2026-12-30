"use client";

import { can, counted } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Truck } from "lucide-react";
import { ButtonLink, IconTile, Panel, Row, Rows } from "@/components/ui";
import { carriersQuery } from "@/lib/carrier-queries";
import { useMe, useModuleIsOn } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";

/** شحنات عند شركة توصيل بلا خبر منذ يوم. المتابعة تسأل الشركة لا الزبون */
export function SilentCarriers() {
  const isOn = useModuleIsOn("carriers");
  const mayAsk = can(useMe(), "shipments.follow_up");
  const scope = useTicketScope();
  const enabled = !!scope && isOn && mayAsk;
  const query = useQuery({
    ...carriersQuery,
    queryKey: [...carriersQuery.queryKey, scope],
    enabled,
  });
  if (!enabled || !query.isSuccess) return null;
  const silent = (query.data?.items ?? []).filter((carrier) => carrier.silent > 0);
  if (silent.length === 0) return null;
  return (
    <Panel>
      <Rows>
        {silent.map((carrier) => (
          <Row
            key={carrier.id}
            mark={<IconTile icon={Truck} tone="warn" />}
            title={`${counted(carrier.silent, "shipment")} عند ${carrier.name} بلا خبر منذ يوم`}
            detail="اسأل الشركة، وسجل ما تقوله"
            aside={
              <ButtonLink href={`/carriers/${carrier.id}/parcels?filter=silent`}>افتحها</ButtonLink>
            }
          />
        ))}
      </Rows>
    </Panel>
  );
}
