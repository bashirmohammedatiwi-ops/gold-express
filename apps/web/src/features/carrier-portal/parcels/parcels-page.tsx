"use client";

import {
  GOVERNORATES,
  PORTAL_PLACES,
  PORTAL_SAYINGS,
  PORTAL_VIEWS,
  type PortalParcel,
  type PortalView,
  SIDE_STATES,
  sayingsAt,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  Badge,
  Button,
  FilterSelect,
  ListState,
  LoadMore,
  Notice,
  Panel,
  SearchInput,
  Strip,
  Table,
  Toggle,
  textLink,
} from "@/components/ui";
import { useFilters, useSearchText } from "@/lib/filters";
import { formatMoment, formatNumber, namedDay } from "@/lib/format";
import { NotFromHere } from "../home-page";
import { portalHomeQuery, portalParcelsQuery, useCarrierUser } from "../queries";
import { CarrierPage } from "../shell/page";
import { Phone } from "./phone";
import { reasonText, SayDialog } from "./say-dialog";

/** ما ينتظر التأكيد له شاشته */
const VIEWS = (Object.keys(PORTAL_VIEWS) as PortalView[]).filter((view) => view !== "waiting");
const COUNTED = ["with_you", "due", "to_return", "on_way_back"] as const;
const hasCount = (view: PortalView): view is (typeof COUNTED)[number] =>
  COUNTED.some((one) => one === view);

export function CarrierParcelsPage() {
  const { mayTell } = useCarrierUser();
  const [{ view: asked, governorate, q }, setFilters] = useFilters("view", "governorate", "q");
  const view = VIEWS.find((one) => one === asked) ?? "with_you";
  const { text, setText, settled } = useSearchText(q);
  const home = useQuery(portalHomeQuery).data;
  // من يبحث برقم زبون يتصل لا يعرف أين صارت شحنته
  const filters = { view: settled ? "all" : view, governorate, search: settled };
  const query = useInfiniteQuery({
    ...portalParcelsQuery(filters),
    placeholderData: keepPreviousData,
  });
  const parcels = query.data?.pages.flatMap((page) => page.items) ?? [];
  const [telling, setTelling] = useState<PortalParcel>();
  const [answer, setAnswer] = useState<string>();
  return (
    <CarrierPage title="الشحنات" download={{ name: "portal-parcels", filters }}>
      {!mayTell && <NotFromHere />}
      {answer && <Notice tone="warn">{answer}</Notice>}
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchInput label="رقم الشحنة، أو اسم الزبون أو هاتفه" value={text} onChange={setText} />
        <Strip>
          {VIEWS.map((one) => (
            <Toggle
              key={one}
              pressed={view === one && !settled}
              onChange={() => {
                setText("");
                setFilters({ view: one, q: "" });
              }}
            >
              {PORTAL_VIEWS[one]}
              {home && hasCount(one) && (
                <b className="ms-2 tabular-nums">{formatNumber(home.counts[one])}</b>
              )}
            </Toggle>
          ))}
        </Strip>
        {home && home.governorates.length > 1 && (
          <FilterSelect
            label="المحافظة"
            value={governorate}
            onChange={(event) => setFilters({ governorate: event.target.value })}
            className="sm:w-48!"
          >
            <option value="">كل المحافظات</option>
            {home.governorates.map((code) => (
              <option key={code} value={code}>
                {GOVERNORATES[code]}
              </option>
            ))}
          </FilterSelect>
        )}
      </div>
      <Panel>
        {parcels.length > 0 && (
          <Table
            head={[
              "الشحنة",
              // الاسم والعنوان يُعرفان وحدهما في بطاقة الهاتف
              ...["الزبون", "العنوان"].map((name) => <span key={name}>{name}</span>),
              ...["تقبضون", "آخر خبر", ""],
            ]}
          >
            {parcels.map((parcel) => (
              <ParcelRow
                key={parcel.id}
                parcel={parcel}
                onTell={mayTell ? () => setTelling(parcel) : undefined}
              />
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={parcels.length === 0}
          emptyText={emptyText(view, settled)}
        />
        <LoadMore query={query} />
      </Panel>
      {telling && (
        <SayDialog
          parcel={telling}
          onSaid={(message) => {
            setTelling(undefined);
            setAnswer(message ?? undefined);
          }}
          onClose={() => setTelling(undefined)}
        />
      )}
    </CarrierPage>
  );
}

const EMPTY: Partial<Record<PortalView, string>> = {
  with_you: "لا شحنة عندكم الآن. ما نسلّمه لكم يظهر هنا بعد أن تؤكدوا استلامه.",
  due: "لا شحنة حان موعدها.",
  to_return: "لا شحنة ترجع إلينا.",
  on_way_back: "وصلنا كل ما أعدتموه.",
};
const emptyText = (view: PortalView, search: string) =>
  search ? "لا شحنة عندكم بهذا. ما انتهى يُبحث عنه برقمه كاملاً." : (EMPTY[view] ?? "لا شحنات هنا.");

function ParcelRow({ parcel, onTell }: { parcel: PortalParcel; onTell: (() => void) | undefined }) {
  const { number, customer, cod, areaName, governorate, isPart, place } = parcel;
  return (
    <tr>
      <td>
        <Link href={`/shipments/${number}`} className={textLink}>
          <bdi>{number}</bdi>
        </Link>
        {isPart && <span className="block text-xs text-muted">قسم رجع منها</span>}
      </td>
      <td>
        {customer ? (
          <>
            {customer.name}
            <span className="block text-xs">
              <Phone number={customer.phone} />
            </span>
          </>
        ) : (
          <span className="text-muted">انتهت، فاختفت بياناته</span>
        )}
      </td>
      <td className="max-md:basis-full md:max-w-72">
        {[GOVERNORATES[governorate], areaName].filter(Boolean).join("، ")}
        {customer && <span className="block text-xs text-muted">{customer.address}</span>}
      </td>
      <td className="font-semibold tabular-nums">{formatNumber(cod)}</td>
      <td>
        <LastNews parcel={parcel} />
      </td>
      <td className="text-end empty:hidden md:empty:table-cell">
        {onTell && sayingsAt(place, parcel).length > 0 && (
          <Button variant="secondary" aria-label={`سجّل ما حدث للشحنة ${number}`} onClick={onTell}>
            سجّل
          </Button>
        )}
      </td>
    </tr>
  );
}

/** ما قالوه آخر مرة. وما انتهى: كيف انتهى عندنا */
export function LastNews({ parcel }: { parcel: PortalParcel }) {
  const { said, place, state, postponedTo, endedAt } = parcel;
  if (place === "ended") {
    return (
      <>
        <Badge tone={state === "delivered" ? "good" : "neutral"}>{SIDE_STATES[state]}</Badge>
        {endedAt && <span className="block text-xs text-muted">{formatMoment(endedAt)}</span>}
      </>
    );
  }
  if (place === "waiting") return <Badge tone="warn">{PORTAL_PLACES.waiting}</Badge>;
  if (!said) return <span className="text-muted">لا خبر بعد</span>;
  const detail = [
    said.reason && reasonText(said.reason),
    said.saying === "postponed" && postponedTo && `إلى ${namedDay(postponedTo)}`,
    formatMoment(said.at),
  ];
  return (
    <>
      {PORTAL_SAYINGS[said.saying]}
      <span className="block text-xs text-muted">{detail.filter(Boolean).join("، ")}</span>
    </>
  );
}
