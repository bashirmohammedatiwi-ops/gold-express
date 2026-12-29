"use client";

import type { OwnPlace } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Wallet } from "lucide-react";
import {
  IconTile,
  ListState,
  LoadMore,
  Panel,
  Row,
  Rows,
  SearchInput,
  Strip,
  Toggle,
} from "@/components/ui";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { isPlace } from "../orders/lists";
import { OrderTable } from "../orders/order-table";
import { PlacesBar } from "../orders/places-bar";
import { PATH } from "../orders/where";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { merchantOrdersQuery, ownMerchantQuery } from "./queries";

const EMPTY: Record<OwnPlace, string> = {
  yours: "لا شيء عنده الآن. كل طلباته خرجت.",
  company: "لا طلب له عندنا الآن.",
  courier: "لا طلب له مع المندوبين الآن.",
  arrived: "لم يصل له طلب بعد.",
  back: "لا شيء راجع إليه.",
  ended: "لا طلب انتهى بلا توصيل.",
};

/** تاجر واحد من تجار الشريك: أين طلباته، وماله في سطر يفتح تفصيله */
export function MerchantPage({ id }: { id: number }) {
  const query = useQuery(ownMerchantQuery(id));
  const file = query.data;
  const [filters, setFilters] = useFilters("place", "mark", "q");
  const place = isPlace(filters.place) ? filters.place : "company";
  const isOnWay = (PATH as readonly string[]).includes(place);
  const seesOrders = useCan("shipments.read");
  return (
    <PortalPage
      title={file?.merchant.name ?? "التاجر"}
      description={
        file && (
          <>
            رقمه عندك <bdi>{file.merchant.reference}</bdi>
          </>
        )
      }
      back={{ href: "/partner", label: "إلى التجار" }}
      download={
        seesOrders
          ? { name: "partner-shop-shipments", filters: { id, place, q: filters.q } }
          : undefined
      }
      header={
        seesOrders && (
          <div className="pb-4.5">
            <PlacesBar
              counts={file?.counts ?? undefined}
              open={isOnWay && !filters.q ? place : undefined}
              base={`/partner/${id}`}
            />
          </div>
        )
      }
    >
      {!file && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {file?.money && (
        <Panel>
          <Rows>
            <Row
              href={`/partner/${id}/money`}
              mark={<IconTile icon={Wallet} tone="brand" />}
              title="لم يُدفع له بعد"
              detail={file.merchant.isPaidToPartner ? "يخرج في كشوفك" : "يخرج له هو"}
              aside={<bdi className="figure text-xl">{formatNumber(file.money.due)}</bdi>}
            />
          </Rows>
        </Panel>
      )}
      {file && seesOrders && (
        <Orders
          id={id}
          place={place}
          mark={filters.mark}
          q={filters.q}
          onOpen={(change) => setFilters({ place: "", mark: "", q: "", ...change })}
        />
      )}
    </PortalPage>
  );
}

function Orders({
  id,
  place,
  mark,
  q,
  onOpen,
}: {
  id: number;
  place: OwnPlace;
  mark: string;
  q: string;
  onOpen: (change: { place?: OwnPlace; mark?: string }) => void;
}) {
  const { text, setText, settled } = useSearchText(q);
  const isSearching = settled !== "";
  const query = useInfiniteQuery({
    ...merchantOrdersQuery(
      id,
      isSearching ? { q: settled } : { place, mark: mark === "today" ? mark : undefined },
    ),
    placeholderData: keepPreviousData,
  });
  const orders = query.data?.pages.flatMap((page) => page.items) ?? [];
  const open = (change: Parameters<typeof onOpen>[0]) => {
    setText("");
    onOpen(change);
  };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput label="اسم الزبون أو هاتفه أو رقم الطلب" value={text} onChange={setText} />
        <span className="flex-1" />
        <Strip>
          <Toggle
            pressed={place === "back" && !isSearching}
            onChange={() => open({ place: "back" })}
          >
            راجع إليه
          </Toggle>
          <Toggle
            pressed={place === "ended" && !isSearching}
            onChange={() => open({ place: "ended" })}
          >
            انتهى بلا توصيل
          </Toggle>
        </Strip>
      </div>
      {place === "arrived" && !isSearching && (
        <Strip>
          <Toggle pressed={mark === "today"} onChange={() => open({ place, mark: "today" })}>
            اليوم
          </Toggle>
          <Toggle pressed={mark === ""} onChange={() => open({ place })}>
            كل ما وصل
          </Toggle>
        </Strip>
      )}
      <Panel>
        {orders.length > 0 && <OrderTable orders={orders} base={`/partner/${id}/orders`} />}
        <ListState
          query={query}
          empty={orders.length === 0}
          emptyText={isSearching ? "لا طلب له بهذا الاسم أو الرقم." : EMPTY[place]}
        />
        <LoadMore query={query} />
      </Panel>
    </>
  );
}
