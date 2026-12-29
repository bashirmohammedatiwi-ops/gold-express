"use client";

import { can, MESSAGE_STATUSES } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { MailX, RotateCw } from "lucide-react";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  Callout,
  type Figure,
  FilterSelect,
  FormError,
  Headline,
  ListState,
  LoadMore,
  Panel,
  SearchInput,
} from "@/components/ui";
import { MessageTable } from "@/features/messages/message-table";
import { costText, MessagesOffNote } from "@/features/messages/phone-state";
import { messagesStateQuery, phoneMessagesQuery } from "@/features/messages/queries";
import { StopDialog } from "@/features/messages/stop-dialog";
import { StopsPanel } from "@/features/messages/stops-panel";
import { api } from "@/lib/api";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";

/** هل وصل الزبون خبر؟ وما لم يخرج اليوم يُعاد من هنا */
export default function MessagesPage() {
  const me = useMe();
  const manages = can(me, "messages.manage");
  const [filters, setFilters] = useFilters("status", "announcementId");
  const search = useSearchText();
  const asked = { ...filters, q: search.settled };
  const [isStopping, setStopping] = useState(false);
  const state = useQuery(messagesStateQuery).data;
  const query = useInfiniteQuery({
    ...phoneMessagesQuery(asked),
    placeholderData: keepPreviousData,
  });
  const retry = useSave((id: number | null) =>
    api("/messages/retry", { method: "POST", body: { id } }),
  );
  const messages = query.data?.pages.flatMap((page) => page.items) ?? [];
  const isFiltered = Object.values(asked).some(Boolean);
  const cost = state && costText(state.month.parts, state.price);
  const figures: Figure[] = state
    ? [
        { label: "تنتظر", value: formatNumber(state.waiting), href: "/messages?status=waiting" },
        ...(cost ? [{ label: "كلفتها", value: cost }] : []),
      ]
    : [];
  return (
    <Page
      title="سجل الرسائل"
      description="كل رسالة إلى هاتف زبون أو تاجر، وهل وصلت"
      download={{ name: "phone-messages", filters: asked }}
      header={
        state &&
        state.month.sent + state.waiting > 0 && (
          <Headline
            value={formatNumber(state.month.sent)}
            label="رسالة خرجت هذا الشهر"
            figures={figures}
          />
        )
      }
      actions={
        (manages || can(me, "tickets.work")) && (
          <Button variant="secondary" onClick={() => setStopping(true)}>
            <MailX aria-hidden className="size-5" />
            رقم لا يريد رسائلنا
          </Button>
        )
      }
    >
      <MessagesOffNote />
      {state && state.mayRetry > 0 && manages && (
        <Callout
          icon={RotateCw}
          title={`رسائل لم تُرسل اليوم: ${formatNumber(state.mayRetry)}`}
          detail="ما انقطع الاتصال أثناءه قد يكون وصل، فإعادته قد تصل مرتين"
          actions={
            <Button busy={retry.isPending} onClick={() => retry.mutate(null)}>
              أعد إرسالها كلها
            </Button>
          }
        />
      )}
      <FormError error={retry.error} />
      <div className="flex flex-wrap gap-2.5">
        <SearchInput label="هاتف كامل أو رقم شحنة" value={search.text} onChange={search.setText} />
        <FilterSelect
          label="الحال"
          value={filters.status}
          onChange={(event) => setFilters({ status: event.target.value })}
        >
          <option value="">كل الرسائل</option>
          <LabelOptions labels={MESSAGE_STATUSES} />
        </FilterSelect>
        {filters.announcementId && (
          <Button variant="quiet" onClick={() => setFilters({ announcementId: "" })}>
            رسائل إعلان واحد. اعرض الكل
          </Button>
        )}
      </div>
      <Panel>
        {messages.length > 0 && (
          <MessageTable
            messages={messages}
            onRetry={manages ? retry.mutate : undefined}
            busy={retry.isPending}
          />
        )}
        <ListState
          query={query}
          empty={messages.length === 0}
          emptyText={isFiltered ? "لا رسالة بهذا الاختيار." : "لا رسالة بعد. يبقى السجل هنا شهراً."}
        />
        <LoadMore query={query} />
      </Panel>
      <StopsPanel />
      {isStopping && <StopDialog onClose={() => setStopping(false)} />}
    </Page>
  );
}
