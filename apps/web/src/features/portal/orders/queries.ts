import type {
  GoodsAsked,
  Governorate,
  OwnAmountAsk,
  OwnOrderSort,
  OwnPlace,
  OwnShipment,
  OwnShipmentCounts,
  OwnShipmentSummary,
} from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { RARELY } from "@/lib/queries";
import { LIVE } from "@/lib/work-queries";
import { own } from "../api";

export interface OwnArea {
  id: number;
  name: string;
  governorate: Governorate;
}

export const orderCountsQuery = queryOptions({
  queryKey: ["orders", "counts"],
  queryFn: () => own<OwnShipmentCounts>("/shipment-counts"),
  ...LIVE,
});

type Filters = Partial<
  Record<"q" | "code" | "mark" | "reason" | "storeId" | "governorate" | "from" | "to", string>
> & {
  sort?: OwnOrderSort | undefined;
  order?: "asc" | "desc" | undefined;
  channel?: string;
  place?: OwnPlace | undefined;
  view?: "needs" | "running" | undefined;
};
export const ordersQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["orders", "list", filters],
    queryFn: ({ pageParam }) =>
      own<{ items: OwnShipmentSummary[]; nextCursor: number | null }>(
        `/shipments${queryString({ ...filters, cursor: pageParam })}`,
      ),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
    ...LIVE,
  });

/** ما يطلبه فرعنا من البضاعة قبل أن يُحفظ طلبها */
export const ownGoodsAskedQuery = (storeId: number | null) =>
  queryOptions({
    queryKey: ["own-goods-asked", storeId],
    queryFn: () => own<GoodsAsked>(`/goods-asked${queryString({ storeId })}`),
    staleTime: RARELY,
  });

export const orderQuery = (number: string) =>
  queryOptions({
    queryKey: ["order", number],
    queryFn: () => own<OwnShipment>(`/shipments/${number}`),
    ...LIVE,
  });

/** المندوب واقف عند الزبون، وينتظر كلمة على المبلغ */
export const amountAsksQuery = queryOptions({
  queryKey: ["orders", "amounts"],
  queryFn: () => own<OwnAmountAsk[]>("/amounts"),
  ...LIVE,
});

export const ownAreasQuery = queryOptions({
  queryKey: ["own-areas"],
  queryFn: () => own<OwnArea[]>("/areas"),
  staleTime: 300_000,
});

/** أجرة هذا المتجر إلى هذه المنطقة، كما سيحسبها السيرفر عند الحفظ */
export const feeQuery = (storeId: number | null, areaId: number) =>
  queryOptions({
    queryKey: ["own-quote", storeId, areaId],
    queryFn: () => own<{ fee: number }>("/quote", { method: "POST", body: { storeId, areaId } }),
    staleTime: 60_000,
    retry: false,
  });
