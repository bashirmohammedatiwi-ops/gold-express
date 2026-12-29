"use client";

import {
  counted,
  FAILURE_REASONS,
  type FailureReason,
  GOVERNORATES,
  type Governorate,
  LABELS_BY_NUMBER,
  OWN_PLACES,
  type OwnPlace,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { LabelOptions, NamedOptions } from "@/components/choices";
import { FiltersButton } from "@/components/filters-button";
import {
  ButtonLink,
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
import { mayAddOrders, NEW_ORDER } from "../shell/nav";
import { PortalPage } from "../shell/page";
import { OrderTable } from "./order-table";
import { PlacesBar } from "./places-bar";
import { orderCountsQuery, ordersQuery } from "./queries";
import { SelectedBar } from "./selected-bar";
import { PATH } from "./where";

/** أقسام تجمع أكثر من مكان. returned ما رجع وما هو راجع، كما يعدّه التقرير */
const ACROSS = {
  needs: { title: "تنتظر جوابك", empty: "لا طلب ينتظر جوابك.", asks: { view: "needs" } },
  running: { title: "لم تصل بعد", empty: "لا طلب في الطريق.", asks: { view: "running" } },
  returned: { title: "رجعت", empty: "لا طلب رجع.", asks: { mark: "returned" } },
} as const;
type Across = keyof typeof ACROSS;
const isAcross = (text: string): text is Across => text in ACROSS;
const isReason = (text: string): text is FailureReason => text in FAILURE_REASONS;
const isPlace = (text: string): text is OwnPlace => text in OWN_PLACES;

/** الطلبات بمكانها. يفتح على «عندك»، فهو المكان الوحيد الذي ينتظر التاجر فيه عمل */
export function OrdersPage() {
  const me = useMember();
  const governorates = useGovernorates();
  const [filters, setFilters] = useFilters(
    ...(["place", "view", "mark", "q", "storeId", "governorate", "from", "to", "reason"] as const),
  );
  const { q, storeId, governorate, from, to, reason } = filters;
  const { text, setText, settled } = useSearchText(q);
  /** ما يفتحه عدد من شاشة أخرى، من كل الأماكن معاً */
  const view = isAcross(filters.view) ? filters.view : undefined;
  const place = isPlace(filters.place) ? filters.place : "yours";
  const isSearching = settled !== "";
  const counts = useQuery(orderCountsQuery).data;
  const listed = {
    ...{ storeId, governorate, from, to, q: settled },
    // البحث في الطلبات كلها أينما كانت
    ...(isSearching ? {} : view ? { ...ACROSS[view].asks, reason } : { place, mark: filters.mark }),
  };
  const query = useInfiniteQuery({
    ...ordersQuery(listed),
    placeholderData: keepPreviousData,
  });
  const orders = query.data?.pages.flatMap((page) => page.items) ?? [];
  const canSelect = place === "yours" && !view && !isSearching;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const select = (numbers: string[], on: boolean) => {
    const next = new Set(selected);
    for (const number of numbers) {
      if (on) next.add(number);
      else next.delete(number);
    }
    setSelected(next);
  };
  /** تبديل القائمة يمسح البحث والتحديد، فلا يبقى محدداً ما لا يراه */
  const open = (change: Partial<typeof filters>) => {
    setSelected(new Set());
    setText("");
    setFilters({ place: "", view: "", mark: "", q: "", reason: "", ...change });
  };
  const shown = orders.slice(0, LABELS_BY_NUMBER);
  return (
    <PortalPage
      title="الطلبات"
      download={{ name: "my-shipments", filters: listed }}
      actions={
        mayAddOrders(me) && (
          <ButtonLink variant="gold" href={NEW_ORDER} className="max-lg:hidden">
            <Plus aria-hidden className="size-5" />
            طلب جديد
          </ButtonLink>
        )
      }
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
        <SearchInput
          label="اسم الزبون أو هاتفه أو رقم الطلب"
          value={text}
          onChange={(value) => {
            setText(value);
            setSelected(new Set());
          }}
        />
        <FiltersButton
          title="أي طلبات؟"
          empty="كل الأيام والمحافظات"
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
        <span className="flex-1" />
        <Strip>
          {counts && counts.needs > 0 && (
            <Toggle
              pressed={view === "needs" && !isSearching}
              onChange={() => open({ view: "needs" })}
            >
              {ACROSS.needs.title} <Count of={counts.needs} />
            </Toggle>
          )}
          {/* جاء إليها من عدد في شاشة أخرى. الضغطة تخرج منها */}
          {(view === "running" || view === "returned") && (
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
      {canSelect && counts && counts.yours > 0 && (
        <Strip>
          <Toggle pressed={filters.mark === ""} onChange={() => open({ place })}>
            كل ما عندك <Count of={counts.yours} />
          </Toggle>
          <Toggle
            pressed={filters.mark === "unprinted"}
            onChange={() => open({ place, mark: "unprinted" })}
          >
            بلا ملصق <Count of={counts.unprinted} />
          </Toggle>
          <Toggle
            pressed={filters.mark === "held_back"}
            onChange={() => open({ place, mark: "held_back" })}
          >
            أبقيته عندك <Count of={counts.heldBack} />
          </Toggle>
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
        <ListState
          query={query}
          empty={orders.length === 0}
          emptyText={emptyText({
            isSearching,
            view,
            place,
            isNarrow: Boolean(storeId || governorate || from || to || filters.mark),
          })}
        />
        <LoadMore query={query} />
      </Panel>
      {canSelect && (
        <SelectedBar
          orders={orders.filter(({ number }) => selected.has(number))}
          onDone={() => setSelected(new Set())}
        />
      )}
    </PortalPage>
  );
}

const Count = ({ of }: { of: number | undefined }) =>
  of ? <b className="tabular-nums">{formatNumber(of)}</b> : null;

const EMPTY: Record<OwnPlace, string> = {
  yours: "لا شيء عندك الآن. كل طلباتك خرجت.",
  company: "لا طلب لك عندنا الآن.",
  courier: "لا طلب لك مع المندوبين الآن.",
  arrived: "لم يصل طلب بعد.",
  back: "لا شيء راجع إليك.",
  ended: "لا طلب انتهى بلا توصيل.",
};
function emptyText({
  isSearching,
  view,
  place,
  isNarrow,
}: {
  isSearching: boolean;
  view: Across | undefined;
  place: OwnPlace;
  isNarrow: boolean;
}): string {
  if (isSearching) return "لا طلب بهذا الاسم أو الرقم.";
  if (isNarrow) return "لا طلب بهذه الشروط.";
  return view ? ACROSS[view].empty : EMPTY[place];
}
