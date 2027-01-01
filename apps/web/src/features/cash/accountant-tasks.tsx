import { BOX_STATE_LABELS, can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  BookOpen,
  ChevronLeft,
  ClipboardCheck,
  HandCoins,
  type LucideIcon,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { formatNumber, namedDay } from "@/lib/format";
import { branchDayQuery, payoutCountsQuery, remitPlanQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";

/** على الهاتف تنزل تحت العدّ، فهو ما جاء إليه. نعرض حالة العمل فقط. ما يتوقعه الدفتر يبقى مخفياً عن الموظف الذي يعدّ النقد. */
export function AccountantTasks({ branchId }: { branchId: number }) {
  const reader = useMoneyReader();
  const { me } = reader;
  const day = useQuery(branchDayQuery(branchId, reader));
  const remit = useQuery(remitPlanQuery(branchId, reader));
  const pays = can(me, "payouts.prepare");
  const payouts = useQuery({ ...payoutCountsQuery(branchId, reader), enabled: pays });
  const mine = day.data?.boxes.find((box) => box.ownerId === me.id);
  const boxes = day.data?.boxes.filter((box) => box.state !== "checked").length ?? 0;
  const couriers = day.data?.couriers.filter((row) => row.absentCaseId === null).length ?? 0;
  const counts = payouts.isSuccess ? payouts.data : undefined;
  const view = counts?.review
    ? "review"
    : counts?.hand
      ? "hand"
      : counts?.approve
        ? "approve"
        : "review";
  const pending = "جارٍ التحديث…";
  const failed = "تعذّر التحديث";
  const state = day.isError
    ? failed
    : !day.data
      ? pending
      : day.data.closedAt
        ? `انتهى عمل ${namedDay(day.data.day)}`
        : boxes || couriers
          ? `المتبقي · ${formatNumber(couriers)} مندوب، ${formatNumber(boxes)} صندوق`
          : day.data.canClose
            ? "جاهز للإنهاء"
            : "ينتظر المدير";
  return (
    <nav
      aria-label="مهام المحاسب"
      className="grid grid-cols-2 max-lg:order-last gap-2 max-md:[&>:last-child:nth-child(odd)]:col-span-2 md:grid-cols-3 xl:flex"
    >
      <Task
        icon={Wallet}
        href="/box"
        title="جرد الصندوق"
        text={
          day.isError
            ? failed
            : !day.data
              ? pending
              : mine
                ? BOX_STATE_LABELS[mine.state]
                : "الجرد وتسليم العهدة"
        }
      />
      <Task icon={BookOpen} href="/box/statement" title="كشف الصندوق" text="حركات النقد والرصيد" />
      {pays && (
        <Task
          icon={HandCoins}
          href={counts ? `/payouts?view=${view}` : "/payouts"}
          title="حسابات التاجر"
          text={
            payouts.isError
              ? failed
              : !counts
                ? pending
                : counts.review || counts.hand
                  ? `مراجعة ${formatNumber(counts.review)} · تسليم ${formatNumber(counts.hand)}`
                  : counts.approve
                    ? `تنتظر الموافقة · ${formatNumber(counts.approve)}`
                    : "لا دفعات معلقة"
          }
        />
      )}
      <Task
        icon={ArrowLeftRight}
        href="/remit"
        title="التوريد"
        text={
          remit.isError
            ? failed
            : !remit.data
              ? pending
              : remit.data.openTransferId
                ? "متابعة التوريد المفتوح"
                : remit.data.isOverLimit
                  ? "تجاوز الفرع حدّ النقد"
                  : "حركة نقد الفرع"
        }
      />
      <Task icon={ClipboardCheck} href="/branch-days" title="إنهاء يوم الفرع" text={state} />
    </nav>
  );
}

function Task({
  icon: Icon,
  title,
  href,
  text,
}: {
  icon: LucideIcon;
  title: string;
  href: string;
  text: string;
}) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="group flex min-w-0 flex-1 items-center gap-2 rounded-control border border-line bg-panel px-3 py-3 hover:border-link focus-visible:outline-link"
    >
      <Icon aria-hidden className="hidden size-5 shrink-0 text-link sm:block" />
      <span className="min-w-0">
        <b className="block text-sm">{title}</b>
        <span className="block text-xs text-muted">{text}</span>
      </span>
      <ChevronLeft
        aria-hidden
        className="ms-auto size-4 shrink-0 text-muted group-hover:text-link"
      />
    </Link>
  );
}
