"use client";

import {
  counted,
  FAILURE_REASONS,
  GOVERNORATES,
  type Governorate,
  LABELS_BY_NUMBER,
  memberCan,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import {
  CheckLine,
  DateField,
  ListState,
  LoadMore,
  Panel,
  SearchInput,
  SelectField,
  Strip,
  Toggle,
} from "@/components/ui";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatNumber, namedDay } from "@/lib/format";
import { useGovernorates, useMember } from "../queries";
import { PortalPage } from "../shell/page";
import { LabelFinder } from "./label-finder";
import { ACROSS, emptyText, isAcross, isPlace, isReason } from "./lists";
import { OrderSort, sortOf } from "./order-sort";
import { OrderTable } from "./order-table";
import { PaperCount } from "./paper-count";
import { PlacesBar } from "./places-bar";
import { orderCountsQuery, ordersQuery } from "./queries";
import { SelectedBar } from "./selected-bar";
import { PATH } from "./where";

/** الطلبات بمكانها. يفتح على «عندك»، فهو المكان الوحيد الذي ينتظر التاجر فيه عمل */
export function OrdersPage() {
  const me = useMember();
  const governorates = useGovernorates();
  const [filters, setFilters] = useFilters(
    "place",
    "view",
    "mark",
    "q",
    "storeId",
    "governorate",
    "from",
    "to",
    "reason",
    "sort",
    "order",
    "channel",
  );
  const { q, storeId, governorate, from, to, reason, channel } = filters;
  const sorting = sortOf(filters.sort, filters.order);
  const { text, setText, settled } = useSearchText(q);
  /** ما يفتحه عدد من شاشة أخرى، من كل الأماكن معاً */
  const view = isAcross(filters.view) ? filters.view : undefined;
  const place = isPlace(filters.place) ? filters.place : "yours";
  const isSearching = settled !== "";
  const counts = useQuery(orderCountsQuery).data;
  const listed = {
    ...{ storeId, governorate, from, to, channel, q: settled },
    ...sorting,
    // البحث في الطلبات كلها أينما كانت
    ...(isSearching ? {} : view ? { ...ACROSS[view].asks, reason } : { place, mark: filters.mark }),
  };
  const atStore = place === "yours" && !view && !isSearching;
  const canPrint = memberCan(me, "shipments.create") || memberCan(me, "shipments.handover");
  const canSelect = atStore && text.trim() === "" && canPrint;
  /** تبديل القائمة يمسح البحث والتحديد، فلا يبقى محدداً ما لا يراه */
  const open = (change: Partial<typeof filters>) => {
    setText("");
    setFilters({ place: "", view: "", mark: "", q: "", reason: "", ...change });
  };
  /** ما يستحق أن يُفرز مما عنده. ما لا شيء فيه لا يظهر، وما فُتح يبقى حتى يُغلق */
  const marks = [
    { mark: "unprinted", text: "بلا ملصق", count: counts?.unprinted },
    { mark: "held_back", text: "أبقيته عندك", count: counts?.heldBack },
  ].filter(({ mark, count }) => atStore && (count || filters.mark === mark));
  return (
    <PortalPage
      title="الطلبات"
      download={{ name: "my-shipments", filters: listed }}
      header={
        <div className="pb-4.5">
          <PlacesBar
            counts={counts}
            open={
              isSearching || view || !(PATH as readonly string[]).includes(place)
                ? undefined
                : place
            }
          />
        </div>
      }
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput label="اسم الزبون أو هاتفه أو رقم الطلب" value={text} onChange={setText} />
        <LabelFinder storeId={storeId} />
        {canPrint && <PaperCount key={`${me.memberId}/${storeId}`} storeId={storeId} />}
        <OrderSort sorting={sorting} onChange={setFilters} />
        {channel && (
          <Toggle pressed onChange={() => setFilters({ channel: "" })}>
            {channel === "none" ? "دون قناة بيع" : "قناة البيع المحددة"} ×
          </Toggle>
        )}
        <Strip>
          {/* مع القوائم في سطر واحد، فأول طلب على الهاتف أعلى */}
          <span className="flex max-w-64 shrink-0">
            <FiltersButton
              title="أي طلبات؟"
              empty="كل الأيام"
              chosen={[
                storeId && me.stores.find(({ id }) => String(id) === storeId)?.name,
                governorate && GOVERNORATES[governorate as Governorate],
                from && `من ${namedDay(from)}`,
                to && `إلى ${namedDay(to)}`,
              ]}
            >
              {me.stores.length > 1 && (
                <SelectField
                  label="المتجر"
                  value={storeId}
                  onChange={(event) => setFilters({ storeId: event.target.value })}
                >
                  <option value="">كل المتاجر</option>
                  <NamedOptions items={me.stores} />
                </SelectField>
              )}
              <SelectField
                label="المحافظة"
                value={governorate}
                onChange={(event) => setFilters({ governorate: event.target.value })}
              >
                <option value="">كل المحافظات</option>
                <LabelOptions labels={governorates} />
              </SelectField>
              <div className="grid gap-4 sm:grid-cols-2">
                <DateField
                  label="أُضيفت من يوم"
                  value={from}
                  onChange={(event) => setFilters({ from: event.target.value })}
                />
                <DateField
                  label="إلى يوم"
                  value={to}
                  onChange={(event) => setFilters({ to: event.target.value })}
                />
              </div>
            </FiltersButton>
          </span>
          {counts && counts.needs > 0 && (
            <Toggle
              pressed={view === "needs" && !isSearching}
              onChange={() => open({ view: "needs" })}
            >
              {ACROSS.needs.title} <Count of={counts.needs} />
            </Toggle>
          )}
          {/* جاء إليها من عدد في شاشة أخرى. الضغطة تخرج منها */}
          {(view === "running" || view === "returned" || view === "created") && (
            <Toggle pressed={!isSearching} onChange={() => open({})}>
              {ACROSS[view].title}
              {isReason(reason) && `: ${FAILURE_REASONS[reason]}`}
            </Toggle>
          )}
          <Toggle
            pressed={place === "back" && !view && !isSearching}
            onChange={() => open({ place: "back" })}
          >
            راجع إليك <Count of={counts?.returning} />
          </Toggle>
          <Toggle
            pressed={place === "ended" && !view && !isSearching}
            onChange={() => open({ place: "ended" })}
          >
            انتهى بلا توصيل
          </Toggle>
        </Strip>
      </div>
      {marks.length > 0 && (
        <Strip>
          {marks.map(({ mark, text, count }) => (
            <Toggle
              key={mark}
              pressed={filters.mark === mark}
              onChange={() => open({ place, mark: filters.mark === mark ? "" : mark })}
            >
              {text} <Count of={count} />
            </Toggle>
          ))}
        </Strip>
      )}
      {place === "arrived" && !view && !isSearching && (
        <Strip>
          <Toggle
            pressed={filters.mark === "today"}
            onChange={() => open({ place, mark: "today" })}
          >
            اليوم <Count of={counts?.deliveredToday} />
          </Toggle>
          <Toggle pressed={filters.mark === ""} onChange={() => open({ place })}>
            كل ما وصل
          </Toggle>
        </Strip>
      )}
      {/* تغيير الفرز أو التصفية يبدأ تحديداً جديداً ولو كان من رجوع المتصفح */}
      <OrderResults
        key={JSON.stringify([me.memberId, listed, canSelect])}
        listed={listed}
        canSelect={canSelect}
        empty={emptyText({
          isSearching,
          view,
          place,
          isNarrow: Boolean(storeId || governorate || from || to || filters.mark || channel),
        })}
      />
    </PortalPage>
  );
}

const Count = ({ of }: { of: number | undefined }) =>
  of ? <b className="tabular-nums">{formatNumber(of)}</b> : null;

function OrderResults({
  listed,
  canSelect,
  empty,
}: {
  listed: Parameters<typeof ordersQuery>[0];
  canSelect: boolean;
  empty: string;
}) {
  const query = useInfiniteQuery(ordersQuery(listed));
  const orders = query.data?.pages.flatMap((page) => page.items) ?? [];
  const shown = orders.slice(0, LABELS_BY_NUMBER);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const select = (numbers: string[], on: boolean) => {
    const next = new Set(selected);
    for (const number of numbers) {
      if (on) next.add(number);
      else next.delete(number);
    }
    setSelected(next);
  };
  return (
    <>
      <Panel>
        {canSelect && orders.length > 0 && (
          <div className="rounded-t-panel bg-brand-tint px-4 py-1">
            <CheckLine
              checked={shown.every(({ number }) => selected.has(number))}
              onChange={(on) =>
                select(
                  shown.map(({ number }) => number),
                  on,
                )
              }
            >
              حدد {counted(shown.length, "request", "object")}
              {query.hasNextPage && " (المعروض)"}
            </CheckLine>
          </div>
        )}
        {orders.length > 0 && (
          <OrderTable
            orders={orders}
            selected={canSelect ? selected : undefined}
            onSelect={select}
          />
        )}
        <ListState query={query} empty={orders.length === 0} emptyText={empty} />
        <LoadMore query={query} />
      </Panel>
      {canSelect && (
        <SelectedBar
          orders={orders.filter(({ number }) => selected.has(number))}
          onDone={() => setSelected(new Set())}
        />
      )}
    </>
  );
}
