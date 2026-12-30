"use client";

import { dayOfText, formatDate, officialFeeTotals, POSITION_SIDES, REPORTS } from "@dahab/shared";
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
import { queryString } from "@/lib/api";
import { formatDay, formatMoney, formatMonth, formatNumber, isoDate } from "@/lib/format";
import { officialFeesQuery, remitBranchesQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";

import { positionQuery, profitsQuery, settlementsQuery } from "@/lib/report-queries";
import { HomeShortcuts } from "./home-shortcuts";

/** رئيسية المحاسب العام: ما وصله ليعدّه أولاً، ثم أرقام الشركة، وكل رقم يفتح شاشته */
export function AccountsBoard() {
  const reader = useMoneyReader();
  const { me, scope } = reader;
  const remit = useQuery(remitBranchesQuery(reader));
  const branches = remit.isSuccess ? remit.data : undefined;
  const over = branches?.filter(({ isOverLimit }) => isOverLimit).length ?? 0;
  const onTheWay = branches?.filter(({ open }) => open?.status === "sent").length ?? 0;
  return (
    <Page
      title={`أهلاً ${me.fullName.split(" ")[0]}`}
      description={formatDay(new Date())}
      header={
        <>
          {branches && (
            <Headline
              value={formatNumber(onTheWay)}
              label="توريد أُرسل وهو في الطريق إليك"
              figures={[
                { label: "فروع نقدها فوق حده", value: formatNumber(over), isAlert: over > 0 },
              ]}
            />
          )}
          <ReportStatus query={remit} name="ملخص التوريد" cached={!!branches} />
        </>
      }
    >
      <HomeShortcuts />
      <div className="grid items-start gap-4.5 xl:grid-cols-2">
        {scope && (
          <TransferList
            title="مهام التوريد المفتوحة في جميع مراحلها"
            filters={{ kind: "remit", open: "true" }}
            emptyText="لا مهام توريد مفتوحة الآن."
          />
        )}
        {scope && <Figures />}
      </div>
    </Page>
  );
}

interface ReportState {
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: () => Promise<unknown>;
}

function ReportStatus({
  query,
  name,
  cached,
}: {
  query: ReportState;
  name: string;
  cached: boolean;
}) {
  if (query.isPending || (query.isError && query.isFetching)) {
    return (
      <span role="status" className="block px-4 py-2 text-sm">
        جارٍ تحميل {name}…
      </span>
    );
  }
  if (!query.isError) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 text-sm">
      <span role="status">
        {cached ? `تعذّر تحديث ${name}. تظهر آخر قراءة.` : `تعذّر تحميل ${name}.`}
      </span>
      <button
        type="button"
        aria-label={`إعادة تحميل ${name}`}
        className="min-h-10 rounded-control border border-current px-3 font-semibold hover:underline"
        onClick={() => void query.refetch()}
      >
        إعادة المحاولة
      </button>
    </div>
  );
}

interface Figure {
  query: ReportState;
  period: string;
  icon: LucideIcon;
  title: string;
  detail: string;
  value: string | undefined;
  href: string;
}

/** ما لم يصل رقمه بعد يبقى سطره، فلا تقفز الأسطر تحت الإصبع */
function Figures() {
  const reader = useMoneyReader();
  const { scope, expectedUserId } = reader;
  const today = isoDate();
  const month = { from: `${today.slice(0, 7)}-01`, to: today };
  const profitFilters = { ...month, by: "branch" };
  const balanceOptions = positionQuery("", expectedUserId);
  const profitOptions = profitsQuery(profitFilters, expectedUserId);
  const settlementOptions = settlementsQuery(month, expectedUserId);
  const position = useQuery({
    ...balanceOptions,
    queryKey: [...balanceOptions.queryKey, scope],
    gcTime: 0,
    placeholderData: undefined,
  });
  const profits = useQuery({
    ...profitOptions,
    queryKey: [...profitOptions.queryKey, scope],
    gcTime: 0,
    placeholderData: undefined,
  });
  const settlements = useQuery({
    ...settlementOptions,
    queryKey: [...settlementOptions.queryKey, scope],
    gcTime: 0,
    placeholderData: undefined,
  });
  const official = useQuery(officialFeesQuery(reader));
  const fees = official.isSuccess ? official.data.months[0] : undefined;
  const balance = position.isSuccess ? position.data : undefined;
  const period = `من ${formatDate(month.from)} إلى ${formatDate(month.to)}`;
  const figures: Figure[] = [
    {
      query: position,
      icon: Scale,
      title: REPORTS.position.label,
      detail: POSITION_SIDES.ours,
      period: balance
        ? `حتى نهاية ${formatDate(dayOfText(balance.day))}${balance.lastDay ? " · بعده نقد ينتظر العدّ" : ""}`
        : "حتى آخر يوم متاح",
      value: balance && formatMoney(balance.totals.ours),
      href: `/reports/position${queryString({ day: balance && dayOfText(balance.day) })}`,
    },
    {
      query: profits,
      icon: TrendingUp,
      title: REPORTS.profits.label,
      detail: "ما بقي بعد الكلف",
      period,
      value: profits.isSuccess ? formatMoney(profits.data.total.profit) : undefined,
      href: `/reports/profits${queryString(profitFilters)}`,
    },
    {
      query: settlements,
      icon: ArrowRightLeft,
      title: REPORTS.settlements.label,
      detail: "النقص في المبالغ المستلمة",
      period,
      value: settlements.isSuccess ? formatMoney(settlements.data.total.missing) : undefined,
      href: `/reports/settlements${queryString(month)}`,
    },
    {
      query: official,
      icon: Landmark,
      title: "الرسوم الرسمية",
      detail: "المستحق على أجور التسليم",
      period: fees ? formatMonth(fees.month) : "الشهر الحالي",
      value: fees && formatMoney(officialFeeTotals(fees).owed),
      href: "/official-fees",
    },
  ];
  return (
    <Panel className="@container">
      <PanelTitle>أرقام الشركة</PanelTitle>
      <ul className="mx-4 mb-4 grid gap-2 @lg:grid-cols-2">
        {figures.map(({ icon: Icon, title, detail, value, href, query, period }) => (
          <li
            key={href}
            className="flex min-w-0 flex-col overflow-hidden rounded-control border border-line hover:border-link focus-within:border-link"
          >
            <Link
              href={href}
              prefetch={false}
              className="group flex flex-1 flex-col gap-2 px-4 py-3 hover:bg-sand motion-safe:transition-colors"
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
                  {value ?? (query.isError || query.isPending ? null : "لا بيانات")}
                </b>
                <span className="block text-sm">{detail}</span>
                <span className="mt-1 block text-xs text-muted">{period}</span>
              </span>
            </Link>
            <ReportStatus query={query} name={title} cached={value !== undefined} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
