"use client";

import {
  counted,
  type Fading,
  type MerchantActivity,
  PROFIT_DAYS,
  PROFIT_PART_CODES,
  PROFIT_PARTS,
} from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { Notice, Panel, PanelTitle, textLink } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatDate, formatNumber, formatShare } from "@/lib/format";

const PERIOD = "في آخر 12 أسبوعاً";
/** ما بعدها قليل، ويبقى في قائمة الراجع نفسها */
const MOST_REASONS = 6;

/** يخف قبل أن يتوقف، والاتصال به اليوم أسهل من إرجاعه بعد شهر */
export function FadingNotice({ fading }: { fading: Fading }) {
  const usual = `معتاده ${counted(fading.usual, "shipment")} في الأسبوع`;
  return (
    <Notice tone="warn">
      <b className="block text-base">قد يتوقف. اتصل به واعرف السبب</b>
      <span className="text-ink">
        {fading.kind === "silent"
          ? `${usual}، ولم يرسل منذ ${counted(fading.days, "day", "object")}.`
          : `${usual}، وأرسل في آخر سبعة أيام ${fading.last === 0 ? "لا شيء" : counted(fading.last, "shipment", "object")}.`}
      </span>
    </Notice>
  );
}

type Week = MerchantActivity["weeks"][number];

/** كم أرسل كل أسبوع. كل عمود يفتح شحناته */
export function WeeksPanel({ merchantId, weeks }: { merchantId: number; weeks: readonly Week[] }) {
  const top = Math.max(...weeks.map(({ sent }) => sent));
  if (top === 0) return null;
  const highest = weeks.findIndex(({ sent }) => sent === top);
  return (
    <Panel>
      <PanelTitle aside={<span className="text-xs text-muted">{PERIOD}</span>}>
        ما أرسله كل أسبوع
      </PanelTitle>
      <ol className="relative flex px-3 pt-11">
        {weeks.map(({ from, to, sent, returned }, index) => (
          <li key={from} className="min-w-0 flex-1">
            <Link
              href={`/shipments${queryString({ merchantId, createdFrom: from, createdTo: to })}`}
              aria-label={`من ${formatDate(from)} إلى ${formatDate(to)}: أرسل ${sent}، ورجع منها ${returned}`}
              className="group flex h-40 flex-col items-center justify-end border-b border-line"
            >
              {/* الأعلى والأخير مكتوبان، والباقي عند المرور عليه */}
              {(index === highest || index === weeks.length - 1) && (
                <span className="mb-1.5 text-xs font-semibold tabular-nums">
                  {formatNumber(sent)}
                </span>
              )}
              <span
                aria-hidden
                className="w-full max-w-6 rounded-t-sm bg-brand group-hover:bg-link"
                style={{ height: `${(sent / top) * 80}%`, width: "calc(100% - 4px)" }}
              />
              <span
                aria-hidden
                // في مكان واحد فوق الأعمدة، فلا يخرج من البطاقة على الهاتف
                className="pointer-events-none absolute inset-x-3 top-0 mx-auto hidden w-fit rounded-control bg-ink px-3 py-1.5 text-center text-xs text-page group-hover:block group-focus-visible:block"
              >
                {formatDate(from)} إلى {formatDate(to)}: أرسل {formatNumber(sent)}، ورجع منها{" "}
                {formatNumber(returned)}
              </span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="flex justify-between px-4 pt-2 pb-4 text-xs text-muted">
        <span>من {formatDate(weeks[0]?.from ?? "")}</span>
        <span>آخر سبعة أيام</span>
      </p>
    </Panel>
  );
}

/** كم رجع عليه مما أرسل، ولماذا. كل سبب يفتح شحناته */
export function ReturnsPanel({
  merchantId,
  activity: { from, to, returns },
}: {
  merchantId: number;
  activity: MerchantActivity;
}) {
  const { sent, returned, reasons } = returns;
  if (returned === 0) return null;
  const hrefOf = (reasonId?: number) =>
    `/shipments${queryString({
      ...{ merchantId, direction: "return", createdFrom: from, createdTo: to, reasonId },
    })}`;
  const rest = reasons.slice(MOST_REASONS).reduce((sum, { count }) => sum + count, 0);
  return (
    <Panel>
      <PanelTitle
        aside={
          <Link href={hrefOf()} className={textLink}>
            افتح راجعه
          </Link>
        }
      >
        ما رجع عليه
      </PanelTitle>
      <p className="px-5">
        <b className="figure text-3xl">{formatShare(returned / sent)}</b> {formatNumber(returned)}{" "}
        من {counted(sent, "shipment")} أرسلها {PERIOD}
      </p>
      <ul className="grid gap-3 p-5">
        {reasons.slice(0, MOST_REASONS).map(({ id, label, count }) => (
          <li key={label} className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
            {id === null ? (
              <span className="text-muted">{label}</span>
            ) : (
              <Link href={hrefOf(id)} className={textLink}>
                {label}
              </Link>
            )}
            <span className="tabular-nums">
              <b>{formatNumber(count)}</b>{" "}
              <span className="text-xs text-muted">{formatShare(count / returned)}</span>
            </span>
            <span aria-hidden className="col-span-full h-1.5 rounded-pill bg-sand">
              <span
                className="block h-full rounded-pill bg-return"
                style={{ width: `${(count / returned) * 100}%` }}
              />
            </span>
          </li>
        ))}
        {rest > 0 && <li className="text-xs text-muted">وأسباب أخرى: {formatNumber(rest)}</li>}
      </ul>
    </Panel>
  );
}

/** الأجور ناقص كل كلفة وقعت بسببه. مصروفات الفروع لا تُقسم على التجار */
export function ProfitPanel({
  merchantId,
  activity: { from, to, profit },
  place,
}: {
  merchantId: number;
  activity: MerchantActivity;
  /** فرع من ينظر. ربحه منه وحده */
  place: string | null;
}) {
  if (!profit || PROFIT_PART_CODES.every((part) => profit[part] === 0)) return null;
  const costs = PROFIT_PART_CODES.filter((part) => part !== "fees" && profit[part] !== 0);
  return (
    <Panel>
      <PanelTitle
        aside={
          <Link
            href={`/reports/profits${queryString({ merchantId, from, to })}`}
            className={textLink}
          >
            كل شحنة وربحها
          </Link>
        }
      >
        ربحنا منه
      </PanelTitle>
      <p className="px-5">
        <b className={clsx("figure text-3xl", profit.profit < 0 && "text-bad")}>
          {formatNumber(profit.profit)}
        </b>{" "}
        د.ع {PERIOD}
        {place && `، في ${place} وحده`}
      </p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 p-5">
        <dt className="text-muted">{PROFIT_PARTS.fees.label}</dt>
        <dd className="text-end tabular-nums">{formatNumber(profit.fees)}</dd>
        {costs.map((part) => (
          <Cost key={part} label={PROFIT_PARTS[part].label} amount={profit[part]} />
        ))}
        {profit.delivered > 0 && (
          <>
            <dt className="border-t border-line pt-2 text-muted">من كل شحنة دُفعت أجرتها</dt>
            <dd className="border-t border-line pt-2 text-end font-semibold tabular-nums">
              {formatNumber(Math.round(profit.profit / profit.delivered))}
            </dd>
          </>
        )}
      </dl>
      <p className="px-5 pb-5 text-xs text-muted">
        {PROFIT_DAYS}. رواتب الفروع وإيجارها لا تُقسم على التجار.
      </p>
    </Panel>
  );
}

const Cost = ({ label, amount }: { label: string; amount: number }) => (
  <>
    <dt className="text-muted">{label}</dt>
    <dd className="text-end tabular-nums">
      <bdi dir="ltr">{formatNumber(-amount)}</bdi>
    </dd>
  </>
);
