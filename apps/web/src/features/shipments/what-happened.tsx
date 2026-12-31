"use client";

import { can, OPERATIONS, type Operation, type Shipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { ChevronLeft } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Button, Dialog, Opening } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { shipmentAmountsQuery, shipmentChangesQuery } from "@/lib/work-queries";

// كل نافذة تنزل حين يختارها، فالصفحة تُفتح كل دقيقة ولا يُسجل عليها إلا واحدة
const AskAmountDialog = dynamic(
  () => import("@/features/amounts/ask-amount-dialog").then((module) => module.AskAmountDialog),
  { loading: Opening },
);
const TakeBackDialog = dynamic(
  () => import("@/features/amounts/take-back-dialog").then((module) => module.TakeBackDialog),
  { loading: Opening },
);
const ReportDialog = dynamic(
  () => import("@/features/cases/report-dialog").then((module) => module.ReportDialog),
  { loading: Opening },
);
const AskChangeDialog = dynamic(
  () => import("@/features/changes/ask-change-dialog").then((module) => module.AskChangeDialog),
  { loading: Opening },
);
const RecordCallDialog = dynamic(
  () => import("@/features/follow-ups/call-dialogs").then((module) => module.RecordCallDialog),
  { loading: Opening },
);
const RequestCallDialog = dynamic(
  () => import("@/features/follow-ups/call-dialogs").then((module) => module.RequestCallDialog),
  { loading: Opening },
);
const OpenTicketDialog = dynamic(
  () => import("@/features/tickets/open-ticket-dialog").then((module) => module.OpenTicketDialog),
  { loading: Opening },
);
const OperationDialog = dynamic(
  () => import("./operation-dialog").then((module) => module.OperationDialog),
  { loading: Opening },
);

/** ما حدث بكلام من يقوله. واسم العملية تحته كما يُكتب في السجل */
const HAPPENED: Partial<Record<Operation, string>> = {
  cancel: "ألغاها التاجر قبل استلامها",
  warehouse_in: "وصلت إلى المخزن",
  unload: "أُنزلت من الرحلة قبل انطلاقها",
  arrive: "وصلت من الرحلة",
  go_out: "خرج بها المندوب",
  deliver: "استلمها الزبون",
  fail_attempt: "زارها المندوب ولم تُسلَّم",
  postpone: "طلب الزبون موعداً آخر",
  not_reached: "لم يصل إليها المندوب",
  extend_keep: "تبقى مع المندوب يوماً آخر",
  report_missing: "نبحث عنها ولا نجدها",
  back_to_warehouse: "أعادها المندوب إلى المخزن",
  hand_over: "أخذها مندوب آخر",
  confirm_return: "لن يستلمها الزبون",
  resend: "الزبون يريدها بعد أن رجعت",
  declare_lost: "ضاعت أو تلفت",
  force_deliver: "استلمها الزبون ولم يسجلها المندوب",
  correct_delivery: "سُجّل تسليمها بالخطأ",
  cancel_delivery: "سُجّل تسليمها بالخطأ",
  explain_off_hours: "سُلّمت خارج الدوام لسبب",
};
const DANGEROUS: readonly Operation[] = ["cancel", "declare_lost"];

interface Option {
  key: string;
  /** ما حدث */
  title: string;
  /** ما يُسجل به */
  detail: string;
  isDangerous?: boolean;
  dialog: (onClose: () => void) => ReactNode;
}

/** كل ما يُسجل على الشحنة من زر واحد: يختار ما حدث، ويرى الممكن الآن لدوره وحده */
export function WhatHappened({
  shipment,
  isWaiting,
}: {
  shipment: Shipment;
  /** ذهبي ما دامت تنتظر أحداً، ثم يهدأ بعد أن ينتهي أمرها */
  isWaiting: boolean;
}) {
  const options = useOptions(shipment);
  // الخيار نفسه لا رمزه: يبقى ما يكتبه أمامه ولو حرّكها غيره في هذه اللحظة
  const [open, setOpen] = useState<"list" | Option>();
  const close = () => setOpen(undefined);
  const button = useRef<HTMLButtonElement>(null);
  // النافذة الثانية فُتحت من الأولى وقد ذهبت، فيعود التركيز إلى الزر نفسه بعد أن تُغلق
  useEffect(() => {
    const timer = open ? 0 : setTimeout(() => button.current?.focus());
    return () => clearTimeout(timer);
  }, [open]);
  if (options.length === 0) return null;
  return (
    <>
      <Button
        variant={isWaiting ? "gold" : "primary"}
        size="main"
        className="sm:self-start sm:px-10 lg:self-center"
        onClick={(event) => {
          button.current = event.currentTarget;
          setOpen("list");
        }}
      >
        ماذا حدث؟
      </Button>
      {open === "list" && (
        <Dialog title="ماذا حدث؟" description="الممكن لك على هذه الشحنة الآن" onClose={close}>
          <ul className="grid gap-1.5">
            {options.map((option) => (
              <li key={option.key}>
                <button
                  type="button"
                  onClick={() => setOpen(option)}
                  className="flex min-h-15 w-full items-center gap-3 rounded-control bg-sand px-3.5 py-2.5 text-start hover:bg-brand-tint"
                >
                  <span className="min-w-0 flex-1">
                    <b className={clsx("block", option.isDangerous && "text-bad")}>
                      {option.title}
                    </b>
                    <span className="block text-sm text-muted">{option.detail}</span>
                  </span>
                  <ChevronLeft aria-hidden className="size-5 shrink-0 text-muted" />
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {typeof open === "object" && open.dialog(close)}
    </>
  );
}

function useOptions(shipment: Shipment): Option[] {
  const { number, operations } = shipment;
  const isDangerous = (code: Operation) => DANGEROUS.includes(code);
  const direct = operations.map(
    (code): Option => ({
      key: code,
      title: HAPPENED[code] ?? OPERATIONS[code].label,
      detail: OPERATIONS[code].label,
      isDangerous: isDangerous(code),
      dialog: (onClose) => <OperationDialog {...{ number, onClose }} operation={code} />,
    }),
  );
  return [
    ...direct.filter((option) => !option.isDangerous),
    ...takesBack(shipment),
    ...callsOn(shipment, useMe()),
    ...useRequests(number),
    ...useReports(number),
    ...direct.filter((option) => option.isDangerous),
  ];
}

/** من يصحح تسليمها يرجع قطعة منها. والتي رجع منها شيء لا يرجع منها ثانية */
function takesBack(shipment: Shipment): Option[] {
  const mayCorrect = shipment.operations.some(
    (code) => code === "correct_delivery" || code === "cancel_delivery",
  );
  if (shipment.status !== "delivered" || !mayCorrect) return [];
  return [
    {
      key: "take_back",
      title: "أرجع الزبون قطعة",
      detail: "إرجاع قطعة بعد التسليم",
      dialog: (onClose) => <TakeBackDialog {...{ shipment, onClose }} />,
    },
  ];
}

/** اتصل الزبون بنا، أو يحتاج المندوب الواقف عنده من يتصل */
function callsOn(
  { number, status, direction, carrier }: Shipment,
  me: ReturnType<typeof useMe>,
): Option[] {
  if (direction === "return") return [];
  const isOut = status === "out_for_delivery";
  const options: Option[] = [];
  if (isOut && !carrier && can(me, "couriers.witness")) {
    options.push({
      key: "request_call",
      title: "المندوب عند الزبون ويحتاج من يتصل",
      detail: "اطلب اتصالاً عاجلاً",
      dialog: (onClose) => <RequestCallDialog {...{ number, onClose }} />,
    });
  }
  if ((isOut || status === "at_warehouse") && can(me, "shipments.follow_up")) {
    options.push({
      key: "record_call",
      title: "تكلمت مع الزبون أو التاجر",
      detail: "سجّل اتصالاً",
      dialog: (onClose) => <RecordCallDialog {...{ number, onClose }} />,
    });
  }
  return options;
}

/** ما يطلبه التاجر أو الزبون، إذا كان منه ما يُقبل الآن */
function useRequests(number: string): Option[] {
  const scope = useTicketScope();
  const me = useMe();
  const enabled = !!scope && can(me, "shipments.read");
  const c = shipmentChangesQuery(number);
  const a = shipmentAmountsQuery(number);
  const changeQuery = useQuery({ ...c, queryKey: [...c.queryKey, scope], enabled });
  const amountQuery = useQuery({ ...a, queryKey: [...a.queryKey, scope], enabled });
  const changes = enabled && changeQuery.isSuccess ? changeQuery.data : undefined;
  const amounts = enabled && amountQuery.isSuccess ? amountQuery.data : undefined;
  const asks = amounts?.asks;
  const isAsked = amounts?.items[0]?.status === "waiting";
  const options: Option[] = [];
  if (changes?.options.some(({ allow }) => allow !== "no")) {
    options.push({
      key: "change",
      title: "التاجر أو الزبون يريد تغييراً",
      detail: "طلب تغيير: الموعد أو العنوان أو الهاتف أو الإلغاء",
      dialog: (onClose) => <AskChangeDialog {...{ number, changes, onClose }} />,
    });
  }
  if (asks && !asks.stopped && !isAsked) {
    options.push({
      key: "amount",
      title: "الزبون يريد مبلغاً آخر أو يعيد شيئاً",
      detail: "طلب من الزبون: يوافق عليه التاجر",
      dialog: (onClose) => <AskAmountDialog {...{ number, onClose }} current={asks.current} />,
    });
  }
  return options;
}

function useReports(number: string): Option[] {
  const me = useMe();
  const router = useRouter();
  const works = can(me, "cases.work");
  const options: Option[] = [];
  if (works || can(me, "tickets.work")) {
    options.push({
      key: "ticket",
      title: "اتصل أحد يسأل أو يشتكي",
      detail: "افتح طلباً من مكالمة",
      dialog: (onClose) => <OpenTicketDialog {...{ number, onClose }} />,
    });
  }
  if (works) {
    options.push({
      key: "report",
      title: "فيها مشكلة تحتاج من يحقق",
      detail: "بلّغ عن مشكلة",
      dialog: (onClose) => (
        <ReportDialog {...{ number, onClose }} onDone={(id) => router.push(`/cases/${id}`)} />
      ),
    });
  }
  return options;
}
