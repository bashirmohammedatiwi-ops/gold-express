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
import { ArrowRightLeft, Landmark, type LucideIcon, Scale, TrendingUp } from "lucide-react";
import { Page } from "@/components/page";
import { Headline, IconTile, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { TransferList } from "@/features/transfers/transfer-list";
import { formatDay, formatMoney, formatMonth, formatNumber, isoDate } from "@/lib/format";
import { officialFeesQuery, remitBranchesQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";
import { positionQuery, profitsQuery, settlementsQuery } from "@/lib/report-queries";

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
    <Panel>
      <PanelTitle>أرقام الشركة</PanelTitle>
      <Rows>
        {figures.map(({ icon, title, detail, value, href }) => (
          <Row
            key={href}
            mark={<IconTile icon={icon} tone="brand" />}
            title={title}
            detail={detail}
            href={href}
            aside={<b className="tabular-nums">{value ?? "…"}</b>}
          />
        ))}
      </Rows>
    </Panel>
  );
}
