"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ButtonLink, ListState, NotAllowed, Panel } from "@/components/ui";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PortalPage } from "../shell/page";
import { OrderForm } from "./order-form";
import { valuesOfOrder } from "./order-values";
import { orderQuery } from "./queries";

/** النموذج نفسه الذي أضافه به. بعد أن نستلمه تُطلب التغييرات من صفحته */
export function EditOrder({ number }: { number: string }) {
  const router = useRouter();
  const query = useQuery({ ...orderQuery(number), refetchInterval: false });
  const order = query.data;
  const page = `/orders/${number}`;
  const save = useSave((body: object) => send(`/shipments/${number}`, body, "PUT"));
  return (
    <PortalPage
      title={order ? `تعديل طلب ${order.recipientName ?? number}` : "تعديل الطلب"}
      back={{ href: page, label: "إلى الطلب" }}
    >
      {!order && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {order && !order.mayEdit && (
        <Panel>
          <NotAllowed
            title="لا يُعدّل من هنا"
            detail="استلمناه منك أو انتهى. ما يتغير فيه الآن تطلبه من صفحته."
          >
            <ButtonLink href={page}>افتح الطلب</ButtonLink>
          </NotAllowed>
        </Panel>
      )}
      {order?.mayEdit && (
        <OrderForm
          start={valuesOfOrder(order)}
          storeId={order.storeId}
          save={save}
          submitLabel="احفظ التعديل"
          below={
            order.isPrinted
              ? "إذا غيّرت العنوان أو الهاتف أو المبلغ فاطبع ملصقه من جديد."
              : "يبقى عندك حتى تسلّمه للمندوب."
          }
          onSave={(body) => save.mutate(body, { onSuccess: () => router.push(page) })}
        />
      )}
    </PortalPage>
  );
}
