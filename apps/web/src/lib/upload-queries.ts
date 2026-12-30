/** ملفات الشحنات: سجلها، وملف واحد وأسطره */
import type { Me, StaffUpload, UploadLine, UploadLogRow } from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { meQuery } from "./queries";
import { type Filters, listQuery } from "./work-queries";

export const uploadLogQuery = (filters: Filters) =>
  listQuery<UploadLogRow>("shipment-uploads", filters);
export const uploadQuery = (id: number) =>
  queryOptions({
    queryKey: ["shipment-upload", id],
    queryFn: () => api<StaffUpload>(`/shipment-uploads/${id}`),
  });
export const uploadLinesQuery = (id: number, filters: Filters) =>
  listQuery<UploadLine>(`shipment-uploads/${id}/lines`, filters);

export function useUploadScope() {
  return uploadScopeOf(useQuery(meQuery).data);
}

export function uploadScopeOf(account: Me | undefined) {
  if (!account) return "";
  const me = account.user;
  const cover = account.cover?.id;
  return JSON.stringify([
    me.id,
    cover,
    me.scope,
    me.regionId,
    me.branchId,
    me.role,
    me.permissions.toSorted(),
  ]);
}
