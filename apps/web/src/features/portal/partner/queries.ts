import type {
  OwnMerchantFile,
  OwnMerchantList,
  OwnMerchantView,
  OwnPlace,
  OwnShipment,
  OwnShipmentList,
  PartnerOverview,
} from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { LIVE } from "@/lib/work-queries";
import { own } from "../api";

const MERCHANTS = "/partner/merchants";

export const partnerQuery = queryOptions({
  queryKey: ["partner"],
  queryFn: () => own<PartnerOverview>("/partner"),
});

export const ownMerchantsQuery = (filters: { view: OwnMerchantView; q: string }) =>
  infiniteQueryOptions({
    queryKey: ["partner", "merchants", filters],
    queryFn: ({ pageParam }) =>
      own<OwnMerchantList>(`${MERCHANTS}${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });

export const ownMerchantQuery = (id: number) =>
  queryOptions({
    queryKey: ["partner", "merchant", id],
    queryFn: () => own<OwnMerchantFile>(`${MERCHANTS}/${id}`),
    ...LIVE,
  });

export const merchantOrdersQuery = (
  id: number,
  filters: { q?: string; place?: OwnPlace; mark?: string | undefined },
) =>
  infiniteQueryOptions({
    queryKey: ["partner", "merchant", id, "orders", filters],
    queryFn: ({ pageParam }) =>
      own<OwnShipmentList>(
        `${MERCHANTS}/${id}/shipments${queryString({ ...filters, cursor: pageParam })}`,
      ),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
    ...LIVE,
  });

export const merchantOrderQuery = (id: number, number: string) =>
  queryOptions({
    queryKey: ["partner", "merchant", id, "order", number],
    queryFn: () => own<OwnShipment>(`${MERCHANTS}/${id}/shipments/${number}`),
    ...LIVE,
  });
