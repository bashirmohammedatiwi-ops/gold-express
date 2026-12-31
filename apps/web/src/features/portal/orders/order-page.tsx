"use client";

import { inOrderWords, type OwnShipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ListTodo, MessageCircle, Pencil, TriangleAlert } from "lucide-react";
import { useState } from "react";
import {
  Button,
  ButtonLink,
  Callout,
  CopyButton,
  FormError,
  ListState,
  Panel,
  PanelTitle,
} from "@/components/ui";
import { ProblemDialog } from "../help/problem-dialog";
import { PortalPage } from "../shell/page";
import { AddToOrder } from "./add-to-order";
import { AmountAsk } from "./amount-ask";
import { CancelOrder } from "./cancel-order";
import { ChangeDialog } from "./change-dialog";
import { type Changeable, mayAskFor } from "./changes";
import { ChangesPanel } from "./changes-panel";
import { useHoldBack } from "./hold-back";
import { OrderFacts, OrderMoney, OrderMoves } from "./order-details";
import { OrderRoad } from "./order-road";
import { OrderTogether } from "./order-together";
import { PrintLabels } from "./print-labels";
import { orderQuery } from "./queries";
import { nextHref } from "./where";

/** طلب واحد: أين هو، وما على صاحبه الآن، ثم كل ما يُعرف عنه */
export function OrderPage({ number }: { number: string }) {
  const query = useQuery(orderQuery(number));
  const order = query.data;
  return (
    <PortalPage
      title={order ? `طلب ${order.recipientName ?? order.recipientPhone}` : "الطلب"}
      description={<bdi>{number}</bdi>}
      back={{ href: "/orders", label: "إلى الطلبات" }}
      download={{ name: "my-shipment", filters: { number } }}
      header={order && <OrderRoad order={order} />}
      actions={order && <Actions order={order} />}
    >
      {!order && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {order && (
        <>
          <NextStep order={order} />
          <OrderTogether order={order} />
          <div className="grid items-start gap-4.5 lg:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="grid min-w-0 gap-4.5 max-lg:order-last">
              {!order.mayEdit && <ChangesPanel order={order} />}
              <OrderFacts order={order} />
              <OrderMoves order={order} />
              {order.mayEdit && <CancelOrder order={order} />}
            </div>
            <div className="grid min-w-0 gap-4.5">
              <OrderMoney order={order} />
              <ForCustomer order={order} />
            </div>
          </div>
        </>
      )}
    </PortalPage>
  );
}

/** ما ليس الخطوة التالية: التعديل، وإبقاؤه عنده، والتبليغ عن مشكلة */
function Actions({ order }: { order: OwnShipment }) {
  const hold = useHoldBack();
  const [isReporting, setReporting] = useState(false);
  const { number, mayEdit, mayPrint, isHeldBack, isPrinted } = order;
  return (
    <>
      {mayEdit && (
        <ButtonLink href={`/orders/${number}/edit`}>
          <Pencil aria-hidden className="size-4.5" />
          عدّله
        </ButtonLink>
      )}
      {mayEdit && <AddToOrder order={order} />}
      {mayPrint && (isPrinted || isHeldBack) && (
        <PrintLabels numbers={[number]}>{isPrinted ? "اطبع ثانية" : "اطبع الملصق"}</PrintLabels>
      )}
      {mayPrint && !isHeldBack && (
        <Button
          variant="secondary"
          busy={hold.isPending}
          onClick={() => hold.mutate({ numbers: [number], isHeldBack: true })}
        >
          أبقه عندي
        </Button>
      )}
      {order.mayReport && (
        <Button variant="secondary" onClick={() => setReporting(true)}>
          <TriangleAlert aria-hidden className="size-4.5" />
          عندي مشكلة
        </Button>
      )}
      {hold.error && (
        <p role="alert" className="basis-full font-semibold">
          {hold.error.message}
        </p>
      )}
      {isReporting && (
        <ProblemDialog
          title={`مشكلة في طلب ${order.recipientName ?? number}`}
          kinds={["late", "damaged", "missing_piece", "wrong_goods", "wrong_line", "person"]}
          number={number}
          onClose={() => setReporting(false)}
        />
      )}
    </>
  );
}

const CORRECTS: Partial<Record<string, Changeable>> = {
  fix_phone: "phone",
  fix_address: "address",
  raise_amount: "amount",
};
const WHY: Partial<Record<string, string>> = {
  print: "بلا ملصق لا يعرف المندوب أين يذهب به. اطبعه وألصقه على الطرد.",
  ask_courier: "ملصقه جاهز. اطلب المندوب ليأخذه من عندك.",
  release: "أبقيته عندك، فلا يأخذه المندوب حتى تعيده.",
  fix_phone: "لا يصل المندوب إلى الزبون بهذا الرقم.",
  fix_address: "المندوب يحتاج نقطة دالة أوضح.",
  answer: "تعذر ما طلبت تغييره. اطلب غيره، أو ألغِ التغيير.",
  confirm_count: "عدّه المندوب مع غيره. قارن العدد ثم أكّد.",
  confirm_return: "أعدناه إليك في كشف. أكّد أنه وصلك.",
  collect: "رجع، وينتظرك في فرعنا.",
};

/** خطوة واحدة فيها الزر الذهبي الوحيد في الشاشة. بلا خطوة لا تظهر */
function NextStep({ order }: { order: OwnShipment }) {
  const hold = useHoldBack();
  const [isCorrecting, setCorrecting] = useState(false);
  if (order.amount.ask) return <AmountAsk ask={order.amount.ask} isFirst />;
  const { next, number } = order;
  if (!next) return null;
  const correcting = CORRECTS[next.step];
  const action =
    next.step === "print" ? (
      <PrintLabels numbers={[number]} variant="gold">
        اطبع الملصق
      </PrintLabels>
    ) : next.step === "release" ? (
      <Button
        variant="gold"
        busy={hold.isPending}
        onClick={() => hold.mutate({ numbers: [number], isHeldBack: false })}
      >
        أعده للمندوب
      </Button>
    ) : correcting && order.mayEdit ? (
      <ButtonLink variant="gold" href={`/orders/${number}/edit`}>
        عدّله
      </ButtonLink>
    ) : correcting && mayAskFor(order, correcting) ? (
      <Button variant="gold" onClick={() => setCorrecting(true)}>
        صحّحه
      </Button>
    ) : nextHref(order) !== `/orders/${number}` ? (
      <ButtonLink variant="gold" href={nextHref(order)}>
        افتحه
      </ButtonLink>
    ) : null;
  return (
    <>
      <Callout
        icon={ListTodo}
        title={inOrderWords(next.text)}
        detail={
          <>
            {WHY[next.step]}
            <FormError error={hold.error} />
          </>
        }
        actions={action}
      />
      {isCorrecting && correcting && (
        <ChangeDialog order={order} kind={correcting} onClose={() => setCorrecting(false)} />
      )}
    </>
  );
}

/** رسالة جاهزة لزبونه، وفيها رابط متابعته */
function ForCustomer({ order: { customerText, recipientPhone } }: { order: OwnShipment }) {
  if (!customerText) return null;
  const text = inOrderWords(customerText);
  return (
    <Panel>
      <PanelTitle>أخبر الزبون</PanelTitle>
      <div className="grid gap-3 px-5 pb-5">
        <p className="rounded-control bg-sand p-3.5 text-sm wrap-anywhere">{text}</p>
        <div className="flex flex-wrap gap-2">
          <a
            href={`https://wa.me/964${recipientPhone.replace(/^0/, "")}?text=${encodeURIComponent(text)}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-control bg-brand-tint px-4 font-bold text-link hover:brightness-95"
          >
            <MessageCircle aria-hidden className="size-4.5" />
            واتساب
          </a>
          <CopyButton text={text} />
        </div>
      </div>
    </Panel>
  );
}
