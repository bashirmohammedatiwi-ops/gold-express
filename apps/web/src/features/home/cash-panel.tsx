"use client";

import { CASH_STOPS, type CashStop, type CashStopCode } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import Link from "next/link";
import { ListState, Panel, PanelTitle, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { cashLineQuery } from "@/lib/money-queries";
import { useMoneyReader } from "@/lib/money-reader";

const ABOUT: Record<CashStopCode, { note: string; bar: string }> = {
  couriers: { note: "يُسلّم حين ينتهي يومهم", bar: "bg-link" },
  branches: { note: "عند المحاسبين في الفروع", bar: "bg-link" },
  on_the_way: { note: "أُرسل ولم يؤكَّد وصوله", bar: "bg-gold" },
  company: { note: "وصل إلى الإدارة العامة", bar: "bg-good" },
};

/** أين كل دينار الآن. طول الشريط حصته من النقد كله */
export function CashPanel({ branchId }: { branchId: string }) {
  const query = useQuery({
    ...cashLineQuery(branchId, useMoneyReader()),
    placeholderData: undefined,
  });
  const stops = query.data;
  if (!stops || query.isError)
    return (
      <Panel>
        <PanelTitle>أين النقد الآن (د.ع)</PanelTitle>
        <ListState query={{ ...query, data: undefined }} empty={false} emptyText="" />
      </Panel>
    );
  const total = stops.every(({ amount }) => amount !== null && amount >= 0)
    ? stops.reduce((sum, { amount }) => sum + (amount ?? 0), 0)
    : 0;
  return (
    <Panel className="flex flex-col">
      <PanelTitle
        aside={
          <Link
            prefetch={false}
            href={`/money${branchId && `?branchId=${branchId}`}`}
            className={textLink}
          >
            من يحمله
          </Link>
        }
      >
        أين النقد الآن (د.ع)
      </PanelTitle>
      <ul className="grid flex-1 content-around gap-3.5 px-5 pb-5">
        {stops.map((stop) => (
          <Stop key={stop.code} stop={stop} total={total} />
        ))}
      </ul>
    </Panel>
  );
}

function Stop({ stop: { code, amount }, total }: { stop: CashStop; total: number }) {
  const { note, bar } = ABOUT[code];
  return (
    <li>
      <p className="flex items-end justify-between gap-3">
        <span>
          <span className="block font-semibold">{CASH_STOPS[code]}</span>
          <span className="block text-xs text-muted">{note}</span>
        </span>
        {amount === null ? (
          <span className="text-xs text-muted">يظهر بعد عدّه</span>
        ) : (
          <b className="figure text-lg">{formatNumber(amount)}</b>
        )}
      </p>
      {total > 0 && (
        <span aria-hidden className="mt-1.5 block h-1 rounded-sm bg-sand">
          <span
            className={clsx("block h-full rounded-sm", bar)}
            style={{ width: `${total > 0 ? (Math.max(0, amount ?? 0) / total) * 100 : 0}%` }}
          />
        </span>
      )}
    </li>
  );
}
