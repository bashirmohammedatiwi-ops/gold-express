"use client";

import type { DuePlace, OwnMerchantFile } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Headline, ListState, Notice, Panel, Strip, Toggle } from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatMoney, formatNumber } from "@/lib/format";
import { DueRows } from "../money/due-rows";
import { PortalPage } from "../shell/page";
import { ownMerchantQuery } from "./queries";

type Money = NonNullable<OwnMerchantFile["money"]>;
const PLACES = {
  available: "جاهز له",
  waiting: "عند المندوبين",
  reserved: "في كشف لم يُدفع بعد",
  held: "نتحقق منه",
} as const satisfies Partial<Record<DuePlace, string>>;
type Place = keyof typeof PLACES;
const isPlace = (text: string): text is Place => text in PLACES;
/** ما عليه يُخصم من أول مال يصل، فأسطره مع الجاهز */
const amountIn = (money: Money, place: Place) =>
  place === "available" ? money.available - money.owes : money[place];

/** مال تاجر واحد طلباً طلباً. يُقرأ ولا يُطلب من هنا: يخرج لصاحبه، أو في كشوف الشريك */
export function MerchantMoneyPage({ id }: { id: number }) {
  const query = useQuery(ownMerchantQuery(id));
  const [filters, setFilters] = useFilters("place");
  const { merchant, money } = query.data ?? {};
  const place = isPlace(filters.place) ? filters.place : undefined;
  const shown = (Object.keys(PLACES) as Place[]).filter(
    (one) => one === place || (money && amountIn(money, one) !== 0),
  );
  return (
    <PortalPage
      title={merchant ? `مال ${merchant.name}` : "مال التاجر"}
      description="بالدينار العراقي"
      back={{ href: `/partner/${id}`, label: "إلى التاجر" }}
      download={{ name: "partner-shop-money", filters: { id, place } }}
      header={
        <div className="pb-5">
          <Headline
            value={money ? formatNumber(money.due) : "…"}
            label="لم يُدفع له بعد"
            figures={
              money && money.expected !== 0
                ? [{ label: "له إذا وصل ما في الطريق", value: formatNumber(money.expected) }]
                : []
            }
          />
        </div>
      }
    >
      {!money && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {money && merchant && (
        <>
          <Notice tone="brand">
            {merchant.isPaidToPartner
              ? "يخرج ماله في كشوفك من «المال»، وأنت تدفع له."
              : "يخرج ماله له هو، ويطلبه من حسابه."}
          </Notice>
          {money.owes > 0 && (
            <Notice tone="warn">عليه {formatMoney(money.owes)}، تُخصم من أول مال يصل له.</Notice>
          )}
          <Strip>
            <Toggle pressed={!place} onChange={() => setFilters({ place: "" })}>
              كل ما سُجل له
            </Toggle>
            {shown.map((one) => (
              <Toggle key={one} pressed={place === one} onChange={() => setFilters({ place: one })}>
                {PLACES[one]}{" "}
                <bdi className="font-bold tabular-nums">{formatNumber(amountIn(money, one))}</bdi>
              </Toggle>
            ))}
          </Strip>
          <DueRows
            filter={{ place }}
            merchantId={id}
            emptyText="لا مال له بعد. يظهر هنا مع أول طلب يصل."
          />
        </>
      )}
    </PortalPage>
  );
}
