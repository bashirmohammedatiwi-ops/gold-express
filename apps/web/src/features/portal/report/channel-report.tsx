"use client";

import type { OwnBusinessReport } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Panel, PanelTitle, Toggle, textLink } from "@/components/ui";
import { formatMoney, formatNumber } from "@/lib/format";

const metrics = [
  ["created", "الطلبات"],
  ["pieces", "القطع"],
  ["collected", "التحصيل"],
] as const;
type Metric = (typeof metrics)[number][0];

export function ChannelReport({
  channels,
  ordersOf,
}: {
  channels: OwnBusinessReport["channels"];
  ordersOf: (section: Record<string, string>) => string;
}) {
  const [metric, setMetric] = useState<Metric>("created");
  const total = channels.reduce((sum, row) => sum + row[metric], 0);
  const rows = [...channels].sort(
    (a, b) => b[metric] - a[metric] || (a.channelId ?? 0) - (b.channelId ?? 0),
  );
  const fmt = metric === "collected" ? formatMoney : formatNumber;
  return (
    <Panel>
      <PanelTitle
        aside={
          <div className="flex flex-wrap gap-1">
            {metrics.map(([key, label]) => (
              <Toggle key={key} pressed={key === metric} onChange={() => setMetric(key)}>
                {label}
              </Toggle>
            ))}
          </div>
        }
      >
        أداء قنوات البيع
      </PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        <p className="text-sm text-muted">
          {metric === "collected"
            ? "ما دفعه الزبائن للطلبات التي وصلت."
            : metric === "pieces"
              ? "مجموع القطع في كل الطرود المضافة."
              : "كل طرد برقم مستقل يُحسب طلباً."}{" "}
          الإجمالي <strong className="text-ink">{fmt(total)}</strong>
        </p>
        <ul className="grid gap-4">
          {rows.map((row) => {
            const channel = row.channelId === null ? "none" : String(row.channelId);
            const name = row.channelName ?? "غير محدد";
            const ratio = total > 0 ? (100 * row[metric]) / total : 0;
            return (
              <li key={channel}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    className={`${textLink} min-w-0 wrap-anywhere`}
                    href={ordersOf({
                      channel,
                      view: metric === "collected" ? "" : "created",
                      ...(metric === "collected" && { place: "arrived" }),
                    })}
                  >
                    {name}
                    {row.storeName && (
                      <span className="text-sm text-muted"> · {row.storeName}</span>
                    )}
                  </Link>
                  <span className="figure">
                    {fmt(row[metric])}{" "}
                    <span className="text-sm text-muted">({Math.round(ratio)}٪)</span>
                  </span>
                </div>
                <div aria-hidden className="my-2 h-2 overflow-hidden rounded-full bg-sand">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${ratio}%` }} />
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <Link className={textLink} href={ordersOf({ channel, view: "created" })}>
                    أُضيفت {formatNumber(row.created)}
                  </Link>
                  <Link
                    className={textLink}
                    aria-label={`واصل ${name} ${row.arrived}`}
                    href={ordersOf({ channel, place: "arrived" })}
                  >
                    وصلت {formatNumber(row.arrived)}
                  </Link>
                  <Link
                    className={textLink}
                    aria-label={`راجع ${name} ${row.returned}`}
                    href={ordersOf({ channel, view: "returned" })}
                  >
                    رجعت {formatNumber(row.returned)}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}
