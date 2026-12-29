"use client";

import { inOrderWords, type NoticeList } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { Button, Dot, FormError, ListState, LoadMore, Panel } from "@/components/ui";
import { formatMoment, isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { PortalPage } from "../shell/page";
import { noticesQuery } from "./queries";

type Notice = NoticeList["items"][number];

/** ما حدث ويخصه. الضغطة تفتح ما يتحدث عنه التنبيه وتقرؤه */
export function NoticesPage() {
  const query = useInfiniteQuery(noticesQuery);
  const notices = query.data?.pages.flatMap((page) => page.items) ?? [];
  const newest = notices[0];
  const read = useSave((body: { id: number; andOlder: boolean }) => send("/notices/read", body));
  return (
    <PortalPage
      narrow
      title="التنبيهات"
      description="ما ينتظر منك، ومالك، ويومك"
      actions={
        newest &&
        notices.some(({ isRead }) => !isRead) && (
          <Button
            variant="secondary"
            busy={read.isPending}
            onClick={() => read.mutate({ id: newest.id, andOlder: true })}
          >
            <CheckCheck aria-hidden className="size-5" />
            قرأتها كلها
          </Button>
        )
      }
    >
      <FormError error={read.error} />
      <Panel>
        {notices.length > 0 && (
          <ul className="divide-y divide-line">
            {notices.map((notice) => (
              <li key={notice.id}>
                <Link
                  href={hrefOf(notice)}
                  onClick={() => !notice.isRead && read.mutate({ id: notice.id, andOlder: false })}
                  className="flex min-h-17 items-start gap-3.5 px-5 py-3.5 hover:bg-brand-tint"
                >
                  <span className="pt-2">
                    <Dot tone={notice.isRead ? "none" : "warn"} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={clsx("block", !notice.isRead && "font-bold")}>
                      {!notice.isRead && <span className="sr-only">جديد: </span>}
                      {inOrderWords(notice.title)}
                    </span>
                    <span className="block text-muted">{inOrderWords(notice.text)}</span>
                  </span>
                  <time dateTime={notice.at} className="shrink-0 text-xs text-muted">
                    {formatMoment(notice.at)}
                  </time>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <ListState
          query={query}
          empty={notices.length === 0}
          emptyText="لا تنبيه بعد. إذا احتجنا إليك أو وصل مالك أخبرناك هنا."
        />
        <LoadMore query={query} />
      </Panel>
    </PortalPage>
  );
}

function hrefOf({ opens: { what, id } }: Notice): string {
  switch (what) {
    case "shipment":
      return `/orders/${id}`;
    case "needs":
      return "/orders?view=needs";
    case "handover":
      return `/handover/${id}`;
    case "pickups":
      return "/handover";
    case "ticket":
      return `/help/${id}`;
    case "payout":
      return `/money/payouts/${id}`;
    case "compensation":
      return `/help/compensations/${id}`;
    case "arrived_today":
      return `/orders?place=arrived${id === isoDate() ? "&mark=today" : ""}`;
    // للمندوب وحده، ولا يصل إلى تاجر
    case "reports":
      return "/";
  }
}
