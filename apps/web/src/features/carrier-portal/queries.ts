import type {
  CarrierLine,
  CarrierMe,
  CodeSource,
  PortalHome,
  PortalParcel,
  PortalParcelFile,
  PortalSettlement,
} from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { RARELY } from "@/lib/queries";
import { type Filters, LIVE, listQuery } from "@/lib/work-queries";

export const LOGOUT = "/carrier-app/auth/logout";

export const carrierMeQuery = queryOptions({
  queryKey: ["carrier-me"],
  queryFn: () => api<CarrierMe>("/carrier-app/me"),
  staleTime: RARELY,
});
export const carrierCodeSourceQuery = queryOptions({
  queryKey: ["carrier-code-source"],
  queryFn: () => api<{ from: CodeSource }>("/carrier-app/auth"),
  staleTime: RARELY,
});

/** من يعمل الآن وفي أي شركة. الإطار لا يعرض شاشة قبل أن يعرفه */
export function useCarrierUser(): CarrierMe {
  const { data } = useQuery(carrierMeQuery);
  if (!data) throw new Error("useCarrierUser is only for screens inside the carrier portal");
  return data;
}
export const useIsManager = (): boolean => useCarrierUser().job === "manager";

/** ما ينتظر عملاً. يتجدد وحده، فأكثر من موظف يعمل معاً */
export const portalHomeQuery = queryOptions({
  queryKey: ["carrier-home"],
  queryFn: () => api<PortalHome>("/carrier-app/home"),
  ...LIVE,
});
export const portalParcelsQuery = (filters: Filters) =>
  listQuery<PortalParcel>("carrier-app/parcels", filters);
export const portalParcelQuery = (number: string) =>
  queryOptions({
    queryKey: ["carrier-parcel", number],
    queryFn: () => api<PortalParcelFile>(`/carrier-app/parcels/${encodeURIComponent(number)}`),
  });
export const portalLinesQuery = (filters: Filters) =>
  listQuery<CarrierLine>("carrier-app/lines", filters);
export const portalSettlementsQuery = queryOptions({
  queryKey: ["carrier-settlements-of-ours"],
  queryFn: () => api<{ items: PortalSettlement[] }>("/carrier-app/settlements"),
});
