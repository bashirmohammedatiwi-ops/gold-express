"use client";

import {
  dayOfText,
  formatDate,
  officialFeeTotals,
  POSITION_SIDES,
  REPORTS,
  type ReportName,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRightLeft,
  ChevronLeft,
  Landmark,
  type LucideIcon,
  Scale,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { Page } from "@/components/page";
import { Headline, Panel, PanelTitle } from "@/components/ui";
import { TransferList } from "@/features/transfers/transfer-list";
import { formatDay, formatMoney, formatMonth, formatNumber, isoDate } from "@/lib/format";
import { officialFeesQuery, remitBranchesQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";
import { positionQuery, profitsQuery, settlementsQuery } from "@/lib/report-queries";

import { HomeShortcuts } from "./home-shortcuts";

/** رئيسية المحاسب العام: ما وصله ليعدّه أولاً، ثم أرقام الشركة، وكل رقم يفتح شاشته */
export function AccountsBoard() {
  const me = useMe();
  const { data: branches } = useQuery(remitBranchesQuery);
  const over = branches?.filter(({ isOverLimit }) => isOverLimit).length ?? 0;
  const onTheWay = branches?.filter(({ open }) => open?.status === "sent").length ?? 0;
  return (
    <Page
      title={`أهلاً ${me.fullName.split(" ")[0]}`}
      description={formatDay(new Date())}
      header={
        branches && (
          <Headline
            value={formatNumber(onTheWay)}
            label="توريد في الطريق إليك"
            figures={[
              { label: "فروع نقدها فوق حده", value: formatNumber(over), isAlert: over > 0 },
            ]}
          />
        )
      }
    >
      <HomeShortcuts />
      <div className="grid items-start gap-4.5 xl:grid-cols-2">
        <TransferList
          title="توريد لم يصل بعد"
          filters={{ kind: "remit", open: "true" }}
          emptyText="لا توريد في الطريق الآن."
        />
        <Figures />
      </div>
    </Page>
  );
}

interface Figure {
  icon: LucideIcon;
  title: string;
  detail: string;
  value: string | undefined;
  href: string;
}

/** ما لم يصل رقمه بعد يبقى سطره، فلا تقفز الأسطر تحت الإصبع */
function Figures() {
  const today = isoDate();
  const month = { from: `${today.slice(0, 7)}-01`, to: today };
  const position = useQuery(positionQuery("")).data;
  const profits = useQuery(profitsQuery({ ...month, by: "branch" })).data;
  const settlements = useQuery(settlementsQuery(month)).data;
  const fees = useQuery(officialFeesQuery).data?.months[0];
  const reportOf = (name: ReportName) => `/reports/${name}`;
  const figures: Figure[] = [
    {
      icon: Scale,
      title: REPORTS.position.label,
      detail: position
        ? `${POSITION_SIDES.ours} آخر ${formatDate(dayOfText(position.day))}`
        : POSITION_SIDES.ours,
      value: position && formatMoney(position.totals.ours),
      href: reportOf("position"),
    },
    {
      icon: TrendingUp,
      title: REPORTS.profits.label,
      detail: "ما بقي هذا الشهر بعد الكلف",
      value: profits && formatMoney(profits.total.profit),
      href: reportOf("profits"),
    },
    {
      icon: ArrowRightLeft,
      title: REPORTS.settlements.label,
      detail: "نقص وصل به توريد هذا الشهر",
      value: settlements && formatMoney(settlements.total.missing),
      href: reportOf("settlements"),
    },
    {
      icon: Landmark,
      title: "الرسوم الرسمية",
      detail: fees ? `على أجور ${formatMonth(fees.month)}` : "على أجور هذا الشهر",
      value: fees && formatMoney(officialFeeTotals(fees).owed),
      href: "/official-fees",
    },
  ];
  return (
    <Panel className="@container">
      <PanelTitle>أرقام الشركة</PanelTitle>
      <ul className="mx-4 mb-4 grid gap-2 @lg:grid-cols-2">
        {figures.map(({ icon: Icon, title, detail, value, href }) => (
          <li key={href} className="min-w-0">
            <Link
              href={href}
              className="group flex h-full flex-col gap-2 rounded-control border border-line px-4 py-3 hover:border-link hover:bg-sand motion-safe:transition-colors"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-link">
                <Icon aria-hidden className="size-4.5 shrink-0" />
                {title}
                <ChevronLeft
                  aria-hidden
                  className="ms-auto size-4.5 shrink-0 text-muted group-hover:text-link"
                />
              </span>
              <span className="mt-auto">
                <b className="figure block text-lg [overflow-wrap:anywhere] @xl:text-xl">
                  {value ?? "…"}
                </b>
                <span className="block text-xs text-muted">{detail}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
