"use client";

import { useQuery } from "@tanstack/react-query";
import { ListState, Panel } from "@/components/ui";
import { OrderFacts, OrderMoney, OrderMoves } from "../orders/order-details";
import { OrderRoad } from "../orders/order-road";
import { aboutHim } from "../orders/where";
import { PortalPage } from "../shell/page";
import { merchantOrderQuery } from "./queries";

/** طلب لتاجر من تجار الشريك: أين هو وما حدث له. يغيّره صاحبه من حسابه، أو نظام الشريك */
export function MerchantOrderPage({ id, number }: { id: number; number: string }) {
  const query = useQuery(merchantOrderQuery(id, number));
  const order = query.data;
  return (
    <PortalPage
      title={order ? `طلب ${order.recipientName ?? order.recipientPhone}` : "الطلب"}
      description={<bdi>{number}</bdi>}
      back={{ href: `/partner/${id}`, label: "إلى التاجر" }}
      header={order && <OrderRoad order={order} say={aboutHim} />}
    >
      {!order && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {order && (
        <div className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="grid min-w-0 gap-4.5 max-lg:order-last">
            <OrderFacts order={order} say={aboutHim} />
            <OrderMoves order={order} say={aboutHim} />
          </div>
          <OrderMoney order={order} say={aboutHim} />
        </div>
      )}
    </PortalPage>
  );
}
