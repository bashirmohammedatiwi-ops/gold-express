import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, type LucideIcon, Printer, Truck } from "lucide-react";
import Link from "next/link";
import { formatNumber } from "@/lib/format";
import { LabelFinder } from "../orders/label-finder";
import { ordersAt } from "../orders/places-bar";
import { useCan } from "../queries";
import { handoverWorkQuery, notSentIn } from "../shell/waiting";

/** فتح القائمة للمراجعة فقط. لا نطلب مندوباً ولا نؤكد الطباعة من الرئيسية. */
export function OrderShortcuts({
  unprinted,
  handsOver,
}: {
  unprinted: number | undefined;
  handsOver: boolean;
}) {
  const prints = useCan("shipments.create") || handsOver;
  const work = useQuery({ ...handoverWorkQuery, enabled: handsOver }).data;
  // تُجهّز طلبات المكان معاً. إن بقي فيه ملصق واحد فلا نحسب أياً من طلباته هنا.
  const ready =
    work &&
    notSentIn(work).reduce((sum, place) => sum + (place.unprinted === 0 ? place.ready : 0), 0);
  return (
    <section
      aria-label="اختصارات الطلبات"
      className="card flex min-w-0 flex-wrap items-center gap-2 p-3 sm:gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:w-full max-sm:[&>button]:w-full">
        <LabelFinder storeId="" />
        {!prints && <span className="text-sm text-muted">ابحث برقم الملصق أو الوصل</span>}
      </div>
      {prints && (
        <Shortcut
          icon={Printer}
          title="جاهز للطباعة"
          count={unprinted}
          href={ordersAt("yours", "unprinted")}
        />
      )}
      {handsOver && <Shortcut icon={Truck} title="جاهز للنقل" count={ready} href="/handover" />}
    </section>
  );
}

function Shortcut({
  icon: Icon,
  title,
  count,
  href,
}: {
  icon: LucideIcon;
  title: string;
  count: number | undefined;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group flex min-h-12 min-w-0 flex-1 basis-36 items-center gap-2 rounded-control bg-sand px-3 py-2 hover:bg-brand-tint sm:basis-52"
    >
      <Icon aria-hidden className="size-5 shrink-0 text-link max-sm:hidden" />
      <span className="font-semibold group-hover:text-link">{title}</span>
      <span className="figure ms-auto text-lg wrap-anywhere" aria-busy={count === undefined}>
        {count === undefined ? "—" : formatNumber(count)}
      </span>
      <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted max-sm:hidden" />
    </Link>
  );
}
