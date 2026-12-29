"use client";

import { GOVERNORATES, type OwnGovernoratePrice, type OwnPrices } from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { NamedOptions } from "@/components/choices";
import { FilterSelect, ListState, Notice, Panel, Table } from "@/components/ui";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { RARELY } from "@/lib/queries";
import { own } from "../api";
import { useMember } from "../queries";
import { PortalPage } from "../shell/page";

const pricesQuery = (storeId: string) =>
  queryOptions({
    queryKey: ["own-prices", storeId],
    queryFn: () => own<OwnPrices>(`/prices${queryString({ storeId })}`),
    staleTime: RARELY,
  });
type Price = NonNullable<OwnGovernoratePrice["center"]>;

/** كم يدفع عن كل طلب إلى كل محافظة، كما يُحسب عليه فعلاً */
export function PricesPage() {
  const { stores } = useMember();
  const [{ storeId }, setFilters] = useFilters("storeId");
  const query = useQuery(pricesQuery(storeId));
  const prices = query.data;
  const hasOdd = prices?.governorates.some(({ areas }) => areas.length > 0);
  const back = prices && sameReturnFee(prices.governorates);
  return (
    <PortalPage
      title="أسعار التوصيل"
      description={prices && `لطلباتك التي تخرج من ${prices.branchName}`}
      download={{ name: "my-prices", filters: { storeId } }}
    >
      {stores.length > 1 && (
        <div>
          <FilterSelect
            label="المتجر"
            value={storeId || String(prices?.storeId ?? "")}
            onChange={(event) => setFilters({ storeId: event.target.value })}
          >
            <NamedOptions items={stores} />
          </FilterSelect>
        </div>
      )}
      {prices?.agreedUntil && (
        <Notice tone="warn">
          سعرك المتفق عليه ينتهي يوم {formatDate(prices.agreedUntil)}. بعده يعود السعر العام.
        </Notice>
      )}
      {back !== undefined && (
        <p>
          إذا رجع الطلب إليك: <b>{back === 0 ? "بلا أجرة" : formatMoney(back)}</b>
        </p>
      )}
      <Panel>
        {prices && (
          <Table
            head={[
              ...["المحافظة", "مركز المحافظة", "الأطراف"],
              ...(hasOdd ? ["مناطق سعرها مختلف"] : []),
            ]}
          >
            {samePrices(prices.governorates).map(({ names, center, outskirts, areas }) => (
              <tr key={names[0]}>
                <td className="font-semibold max-md:basis-full">
                  {names.length === prices.governorates.length && names.length > 1
                    ? "كل المحافظات"
                    : names.join("، ")}
                </td>
                <td>
                  <Fee price={center} showsReturn={back === undefined} />
                </td>
                <td>
                  <Fee price={outskirts} showsReturn={back === undefined} />
                </td>
                {hasOdd && (
                  <td className="empty:hidden max-md:basis-full md:empty:table-cell">
                    {areas.map(({ name, fee }) => `${name}: ${formatNumber(fee)}`).join("، ")}
                  </td>
                )}
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={prices?.governorates.length === 0}
          emptyText="لا سعر لك بعد. اسأل فرعك."
        />
      </Panel>
    </PortalPage>
  );
}

const Fee = ({ price, showsReturn }: { price: Price | null; showsReturn: boolean }) =>
  price ? (
    <>
      <b className="font-semibold tabular-nums">{formatMoney(price.fee)}</b>
      {price.isAgreed && <span className="block text-xs text-good">سعر متفق عليه معك</span>}
      {showsReturn && (
        <span className="block text-xs text-muted">إذا رجع: {formatNumber(price.returnFee)}</span>
      )}
    </>
  ) : (
    <span className="text-muted">لا نوصل إليه الآن</span>
  );

/** من سعرهما واحد في سطر واحد، والسطر الأكبر أولاً: الأغلب سعر واحد لا تسعة عشر سطراً متشابهاً */
function samePrices(governorates: readonly OwnGovernoratePrice[]) {
  const groups = Map.groupBy(governorates, ({ center, outskirts, areas }) =>
    JSON.stringify([center, outskirts, areas]),
  );
  return [...groups.values()]
    .flatMap((same) => {
      const [first] = same;
      const names = same.map(({ governorate }) => GOVERNORATES[governorate]);
      return first ? [{ ...first, names }] : [];
    })
    .toSorted((a, b) => b.names.length - a.names.length);
}

/** واحدة لكل مكان في الغالب، فتُقال مرة فوق الجدول. undefined إذا اختلفت */
function sameReturnFee(governorates: OwnPrices["governorates"]): number | undefined {
  const fees = new Set(
    governorates
      .flatMap(({ center, outskirts, areas }) => [center, outskirts, ...areas])
      .flatMap((price) => price?.returnFee ?? []),
  );
  return fees.size === 1 ? [...fees][0] : undefined;
}
