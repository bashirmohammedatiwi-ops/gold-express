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
                <NoticeRow
                  notice={notice}
                  onRead={() => !notice.isRead && read.mutate({ id: notice.id, andOlder: false })}
                />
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

const ROW = "flex min-h-17 w-full items-start gap-3.5 px-5 py-3.5 text-start hover:bg-brand-tint";

function NoticeRow({ notice, onRead }: { notice: Notice; onRead: () => void }) {
  const href = hrefOf(notice);
  const { isRead, title, text, at } = notice;
  // الإعلان كُتب للتجار بكلمات صاحبه، ويُقرأ كله هنا فلا صفحة خلفه
  const words = href === null ? (own: string) => own : inOrderWords;
  const content = (
    <>
      <span className="pt-2">
        <Dot tone={isRead ? "none" : "warn"} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={clsx("block", !isRead && "font-bold")}>
          {!isRead && <span className="sr-only">جديد: </span>}
          {words(title)}
        </span>
        <span
          className={clsx(
            "block",
            href === null ? "whitespace-pre-line wrap-anywhere" : "text-muted",
          )}
        >
          {words(text)}
        </span>
      </span>
      <time dateTime={at} className="shrink-0 text-xs text-muted">
        {formatMoment(at)}
      </time>
    </>
  );
  if (href !== null) {
    return (
      <Link href={href} onClick={onRead} className={ROW}>
        {content}
      </Link>
    );
  }
  if (isRead) return <div className={ROW}>{content}</div>;
  return (
    <button type="button" onClick={onRead} className={ROW}>
      {content}
    </button>
  );
}

/** null لما يُقرأ في مكانه */
function hrefOf({ opens: { what, id } }: Notice): string | null {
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
    case "announcement":
      return null;
    // للمندوب وحده، ولا يصل إلى تاجر
    case "reports":
      return "/";
  }
}
