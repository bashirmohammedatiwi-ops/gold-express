/** ملفات الشحنات: سجلها، وملف واحد وأسطره */
import type { StaffUpload, UploadLine, UploadLogRow } from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api } from "./api";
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
