/** قراءات شركات التوصيل: الاتفاق والحساب للإدارة، والقوائم للمخزن، والأخبار للمتابعة */
import type {
  CarrierBatch,
  CarrierFile,
  CarrierLine,
  CarrierParcel,
  CarrierRow,
  CarrierSettlement,
  CarrierStatuses,
  CarrierWaiting,
  CarrierWork,
} from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";
import { LIVE, listQuery } from "./work-queries";

interface Items<T> {
  items: T[];
}
export const carriersQuery = queryOptions({
  queryKey: ["carriers"],
  queryFn: () => api<Items<CarrierRow>>("/carriers"),
  ...LIVE,
});
export const carrierQuery = (id: number) =>
  queryOptions({
    queryKey: ["carriers", id],
    queryFn: () => api<CarrierFile>(`/carriers/${id}`),
    ...LIVE,
  });
export const carrierStatusesQuery = (id: number) =>
  queryOptions({
    queryKey: ["carriers", id, "statuses"],
    queryFn: () => api<CarrierStatuses>(`/carriers/${id}/statuses`),
  });
export const carrierSettlementsQuery = (id: number) =>
  queryOptions({
    queryKey: ["carriers", id, "settlements"],
    queryFn: () => api<Items<CarrierSettlement>>(`/carriers/${id}/settlements`),
  });
export const carrierLinesQuery = (id: number, filter: string) =>
  listQuery<CarrierLine>(`carriers/${id}/lines`, { filter });
export const carrierParcelsQuery = (id: number, filter: string) =>
  listQuery<CarrierParcel>(`carriers/${id}/parcels`, { filter });

/** ما على رف هذا الفرع لكل شركة */
export const carriersWaitingQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["carrier-work", branchId],
    queryFn: () => api<Items<CarrierWaiting>>(`/carrier-work${queryString({ branchId })}`),
    ...LIVE,
  });
export const carrierWorkQuery = (id: number, branchId: number) =>
  queryOptions({
    queryKey: ["carriers", id, "work", branchId],
    queryFn: () => api<CarrierWork>(`/carriers/${id}/work${queryString({ branchId })}`),
    ...LIVE,
  });
export const carrierBatchQuery = (id: number) =>
  queryOptions({
    queryKey: ["carrier-batches", id],
    queryFn: () => api<CarrierBatch>(`/carrier-batches/${id}`),
    ...LIVE,
  });
