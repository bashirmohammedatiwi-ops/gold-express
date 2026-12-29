"use client";

import { useQuery } from "@tanstack/react-query";
import { PackageCheck } from "lucide-react";
import { ButtonLink, ListState, Panel, StateNote } from "@/components/ui";
import { useMember } from "../queries";
import { mayAddOrders, NEW_ORDER } from "../shell/nav";
import { PortalPage } from "../shell/page";
import { handoverWorkQuery, isCounting } from "../shell/waiting";
import { ConfirmAsk } from "./confirm-ask";
import { PastHandovers } from "./handover-rows";
import { PackingAsk } from "./packing-ask";
import { PickupPlace } from "./pickup-place";

/** كل ما بين التاجر والمندوب: من يقف عند الباب أولاً، ثم ما يجهّزه له */
export function HandoverPage() {
  const me = useMember();
  const query = useQuery(handoverWorkQuery);
  const work = query.data;
  const confirms = work?.confirms.filter(({ kind }) => kind === "pickup") ?? [];
  const packing = work?.packing ?? [];
  const isAtDoor = packing.length + confirms.length > 0;
  const places =
    work?.places
      .filter(({ ready, heldBack, pickup }) => ready > 0 || heldBack > 0 || pickup)
      // ما عليه فيه عمل قبل ما ينتظر المندوب وحده
      .toSorted((a, b) => Number(a.pickup !== null) - Number(b.pickup !== null)) ?? [];
  return (
    <PortalPage narrow title="للمندوب" description="ما يأخذه المندوب من عندك">
      {!work && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {packing.map((check, index) => (
        <PackingAsk key={check.id} check={check} isFirst={index === 0} />
      ))}
      {confirms.map((row, index) => (
        <ConfirmAsk key={row.id} row={row} isFirst={packing.length === 0 && index === 0} />
      ))}
      {places.map((place, index) => (
        <PickupPlace
          key={place.storeId ?? "own"}
          place={place}
          isCounted={work !== undefined && isCounting(work, place)}
          isFirst={!isAtDoor && index === 0}
        />
      ))}
      {work && places.length === 0 && !isAtDoor && (
        <Panel>
          <StateNote
            icon={PackageCheck}
            title="لا طلب عندك ينتظر المندوب"
            detail="أضف طلباً، ثم ارجع إلى هنا لتطبع ملصقه وتطلب المندوب."
          >
            {mayAddOrders(me) && (
              <ButtonLink variant="gold" href={NEW_ORDER}>
                طلب جديد
              </ButtonLink>
            )}
          </StateNote>
        </Panel>
      )}
      <PastHandovers kind="pickup" title="ما أخذه المندوبون من قبل" />
    </PortalPage>
  );
}
