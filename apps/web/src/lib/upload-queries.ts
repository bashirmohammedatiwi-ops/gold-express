/** ملفات الشحنات: سجلها، وملف واحد وأسطره */
import type { StaffUpload, UploadLine, UploadLogRow } from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { meQuery, useMe } from "./queries";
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
  const me = useMe();
  const cover = useQuery(meQuery).data?.cover?.id;
  const scope = JSON.stringify([
    me.id,
    cover,
    me.scope,
    me.regionId,
    me.branchId,
    me.role,
    me.permissions.toSorted(),
  ]);
  return scope;
}
