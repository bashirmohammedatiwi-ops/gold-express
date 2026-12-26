/** قراءات نقل الفروع. تتجدد وحدها، ففي ليلته يعمل المخزن والمحاسب والإدارة معاً */
import type {
  Opening,
  OpeningFileKind,
  OpeningPerson,
  OpeningRowShown,
  OpeningSummary,
} from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";
import { LIVE } from "./work-queries";

export const openingsQuery = queryOptions({
  queryKey: ["openings"],
  queryFn: () => api<OpeningSummary[]>("/openings"),
  ...LIVE,
});
export const openingQuery = (id: number) =>
  queryOptions({
    queryKey: ["opening", id],
    queryFn: () => api<Opening>(`/openings/${id}`),
    ...LIVE,
  });
export const openingPeopleQuery = (id: number) =>
  queryOptions({
    queryKey: ["opening", id, "people"],
    queryFn: () => api<OpeningPerson[]>(`/openings/${id}/people`),
  });

/** المرفوضة، أو الغائبة عن المسح، أو ما تغيّر سعرها */
export type RowsShown = "refused" | "missing" | "repriced";
export const openingRowsQuery = (id: number, kind: OpeningFileKind, only: RowsShown) =>
  infiniteQueryOptions({
    queryKey: ["opening", id, "rows", kind, only],
    queryFn: ({ pageParam: after }) =>
      api<OpeningRowShown[]>(`/openings/${id}/rows${queryString({ kind, only, after })}`),
    initialPageParam: 0,
    // آخر صفحة تأتي أقصر من مئة أو فارغة
    getNextPageParam: (page) => (page.length < 100 ? undefined : page.at(-1)?.line),
  });
