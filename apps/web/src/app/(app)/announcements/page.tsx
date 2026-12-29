"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Megaphone } from "lucide-react";
import { Page } from "@/components/page";
import { ButtonLink, ListState, LoadMore, Panel } from "@/components/ui";
import { AnnouncementCard } from "@/features/messages/announcement-card";
import { announcementsQuery } from "@/features/messages/queries";

/** خبر واحد لتجار كثيرين. ما ينتظر أولاً بترتيبه، وتحته ما خرج وكم قرأه */
export default function AnnouncementsPage() {
  const query = useInfiniteQuery(announcementsQuery);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      narrow
      title="إعلانات للتجار"
      description="يصل تنبيهات تطبيقهم وبوابتهم بعد موافقة زميل"
      download={{ name: "announcements" }}
      actions={
        <ButtonLink variant="primary" href="/announcements/new">
          <Megaphone aria-hidden className="size-4" />
          إعلان جديد
        </ButtonLink>
      }
    >
      {items.map((one) => (
        <AnnouncementCard key={one.id} announcement={one} />
      ))}
      {(items.length === 0 || query.isError) && (
        <Panel>
          <ListState
            query={query}
            empty={items.length === 0}
            emptyText="لا إعلان بعد. اكتب خبراً يعني تجاراً كثيرين، مثل عطلة أو سعر جديد."
          />
        </Panel>
      )}
      <LoadMore query={query} />
    </Page>
  );
}
