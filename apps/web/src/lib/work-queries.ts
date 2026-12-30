/** قراءات عمل الفرع: المخزن والرحلات والمندوبون. تتجدد وحدها لأن أكثر من شخص يعمل معاً */
import type {
  AreaCouriersList,
  Bag,
  BranchAlert,
  BranchName,
  BranchRouteList,
  Case,
  CaseCounts,
  CaseDetail,
  CasePerson,
  Charge,
  ChargeDetail,
  CompanyGoods,
  CompanyGoodsFile,
  Compensation,
  CourierDay,
  CourierLeave,
  CourierReport,
  CourierRow,
  CustomerPrivacy,
  DeliveryProof,
  DeviceRequest,
  Dispatch,
  FollowUp,
  FollowUpBoard,
  Handover,
  HandoverRow,
  Manifest,
  ManifestFile,
  MissingItem,
  NextFollowUp,
  NextTicket,
  Pickup,
  ReturnCounts,
  ReturnGroup,
  ReturnList,
  ReturnRow,
  ScanRefusals,
  ScanRow,
  ScanSession,
  ScanSessionRow,
  ShipmentAmounts,
  ShipmentChange,
  ShipmentChanges,
  ShipmentPickupCheck,
  StoreWorkItem,
  Ticket,
  TicketCounts,
  TicketDetail,
  TicketReading,
  Trip,
  TripDetail,
  ValueCheck,
  WorkRulesView,
} from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";

export const LIVE = { refetchInterval: 30_000 };
export type Filters = Record<string, string | number>;
interface Listed<T, Cursor> {
  items: T[];
  nextCursor: Cursor | null;
}

export const listQuery = <T, Cursor extends number | string = number>(
  name: string,
  filters: Filters,
  scope?: string,
  expectedUserId?: string,
) =>
  infiniteQueryOptions({
    queryKey: scope === undefined ? [name, filters] : [name, filters, scope],
    queryFn: (context) =>
      api<Listed<T, Cursor>>(
        `/${name}${queryString({ ...filters, cursor: context.pageParam as Cursor | null })}`,
        expectedUserId ? { expectedUserId, signal: context.signal } : undefined,
      ),
    initialPageParam: null as Cursor | null,
    getNextPageParam: (page) => page.nextCursor,
  });
export const tripsQuery = (filters: Filters) => listQuery<Trip>("trips", filters);
export const branchRoutesQuery = (filters: Filters) =>
  queryOptions({
    queryKey: ["branch-routes", filters],
    queryFn: () => api<BranchRouteList>(`/branch-routes${queryString(filters)}`),
  });
export const scanSessionsQuery = (filters: Filters) =>
  listQuery<ScanSessionRow>("scan-sessions", filters);
export const followUpsQuery = (filters: Filters, scope: string, expectedUserId: string) =>
  infiniteQueryOptions({
    queryKey: ["follow-ups", filters, scope],
    queryFn: ({ pageParam, signal }) =>
      api<Listed<FollowUp, string>>(
        `/follow-ups${queryString({ ...filters, cursor: pageParam })}`,
        { expectedUserId, signal },
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: (q) => ((q.state.data?.pages.length ?? 0) > 1 ? false : LIVE.refetchInterval),
    refetchOnWindowFocus: (q) => (q.state.data?.pages.length ?? 0) <= 1,
  });
export const followUpBoardQuery = (branchId: string, scope: string, expectedUserId: string) =>
  queryOptions({
    queryKey: ["follow-ups", "board", branchId, scope],
    queryFn: ({ signal }) =>
      api<FollowUpBoard>(`/follow-up-board${queryString({ branchId })}`, {
        expectedUserId,
        signal,
      }),
    ...LIVE,
  });
export const myFollowUpQuery = (scope: string, expectedUserId: string) =>
  queryOptions({
    queryKey: ["follow-ups", "mine", scope],
    gcTime: 0,
    queryFn: ({ signal }) => api<NextFollowUp>("/follow-ups/mine", { signal, expectedUserId }),
    ...LIVE,
  });
export const nextTicketQuery = (expectedUserId: string) =>
  queryOptions({
    queryKey: ["tickets", "next"],
    queryFn: ({ signal }) => api<NextTicket>("/tickets/next", { signal, expectedUserId }),
    ...LIVE,
  });
export const ticketsQuery = (filters: Filters) => ({
  ...listQuery<Ticket, string>("tickets", filters),
  ...LIVE,
});
export const ticketCountsQuery = (branchId: string | number, scope: string) =>
  queryOptions({
    queryKey: ["tickets", "counts", branchId, scope],
    queryFn: () => api<TicketCounts>(`/ticket-counts${queryString({ branchId })}`),
    ...LIVE,
  });
export const ticketQuery = (id: number, expectedUserId: string) =>
  queryOptions({
    queryKey: ["ticket", id],
    queryFn: ({ signal }) => api<TicketDetail>(`/tickets/${id}`, { signal, expectedUserId }),
    ...LIVE,
  });
/** تحت مفتاح التذكرة، فيتجدد معها */
export const customerPrivacyQuery = (id: number) =>
  queryOptions({
    queryKey: ["ticket", id, "customer-card"],
    queryFn: () => api<CustomerPrivacy>(`/tickets/${id}/customer-card`),
  });
export const ticketReadingQuery = (id: number, expectedUserId: string) =>
  queryOptions({
    queryKey: ["ticket", id, "reading"],
    queryFn: ({ signal }) =>
      api<{ reading: TicketReading | null }>(`/tickets/${id}/reading`, { signal, expectedUserId }),
    ...LIVE,
  });
export const colleaguesQuery = (
  resource: "ticket" | "case",
  id: number,
  expectedUserId: string,
  q: string,
  selectedId: string,
) =>
  queryOptions({
    // الاختيار يحدّد ترتيب التحديث التالي فقط. لا نعيد تحميل القائمة لمجرد اختيار اسم منها.
    queryKey: [resource, id, "colleagues", q],
    queryFn: ({ signal }) =>
      api<CasePerson[]>(
        `/${resource}s/${id}/colleagues?${new URLSearchParams({ q, ...(selectedId && { selectedId }) })}`,
        { signal, expectedUserId },
      ),
    gcTime: 0,
    retry: false,
    ...LIVE,
  });
export const urgentWordsQuery = queryOptions({
  queryKey: ["urgent-words"],
  queryFn: () => api<{ words: string[] }>("/urgent-words"),
});
export const changesQuery = (filters: Filters) => ({
  ...listQuery<ShipmentChange>("changes", filters),
  ...LIVE,
});
export const shipmentChangesQuery = (number: string) =>
  queryOptions({
    queryKey: ["shipment", number, "changes"],
    queryFn: () => api<ShipmentChanges>(`/shipments/${number}/changes`),
    ...LIVE,
  });
export const shipmentAmountsQuery = (number: string) =>
  queryOptions({
    queryKey: ["shipment", number, "amounts"],
    queryFn: () => api<ShipmentAmounts>(`/shipments/${number}/amounts`),
    ...LIVE,
  });
export const deliveryProofQuery = (number: string) =>
  queryOptions({
    queryKey: ["shipment", number, "proof"],
    queryFn: () => api<DeliveryProof>(`/shipments/${number}/proof`),
    ...LIVE,
  });
export const reportsQuery = (
  about: { branchId: number } | { caseId: number },
  scope: string,
  expectedUserId: string,
) =>
  queryOptions({
    queryKey: ["courier-reports", about, scope],
    queryFn: ({ signal }) =>
      api<CourierReport[]>(`/courier-reports${queryString(about)}`, { signal, expectedUserId }),
    ...LIVE,
  });
export const deviceRequestsQuery = (where: { branchId: number } | { courierId: string }) =>
  queryOptions({
    queryKey: ["device-requests", where],
    queryFn: () => api<DeviceRequest[]>(`/device-requests${queryString(where)}`),
    ...LIVE,
  });
export const valueChecksQuery = queryOptions({
  queryKey: ["pickup-checks"],
  queryFn: () => api<ValueCheck[]>("/pickup-checks"),
  ...LIVE,
});
export const shipmentPickupChecksQuery = (number: string) =>
  queryOptions({
    queryKey: ["shipment", number, "pickup-checks"],
    queryFn: () => api<ShipmentPickupCheck[]>(`/shipments/${number}/pickup-checks`),
    ...LIVE,
  });
export const pickupsQuery = (filters: Filters) => ({
  ...listQuery<Pickup>("pickups", filters),
  ...LIVE,
});
export const handoversQuery = (filters: Filters) => ({
  ...listQuery<HandoverRow>("handovers", filters),
  ...LIVE,
});
export const handoverQuery = (id: number) =>
  queryOptions({
    queryKey: ["handover", id],
    queryFn: () => api<Handover>(`/handovers/${id}`),
    ...LIVE,
  });
export const manifestsQuery = (filters: Filters) => ({
  ...listQuery<Manifest>("manifests", filters),
  ...LIVE,
});
export const manifestQuery = (id: number) =>
  queryOptions({
    queryKey: ["manifest", id],
    queryFn: () => api<ManifestFile>(`/manifests/${id}`),
    ...LIVE,
  });
export const casesQuery = (filters: Filters, scope: string, expectedUserId: string) =>
  listQuery<Case, string>("cases", filters, scope, expectedUserId);
export const caseCountsQuery = (
  branchId: string | number,
  scope: string,
  kind = "",
  view: "closed" | undefined,
  expectedUserId: string,
) =>
  queryOptions({
    queryKey: ["cases", "counts", branchId, kind, view, scope],
    queryFn: ({ signal }) =>
      api<CaseCounts>(`/case-counts${queryString({ branchId, kind, view })}`, {
        expectedUserId,
        signal,
      }),
    // عدّ الأرشيف يواكب تحميل قائمته ولا يُعاد دورياً على كامل السنوات.
    ...(view === "closed" ? { refetchInterval: false as const } : LIVE),
  });
export const caseQuery = (id: number, scope: string, expectedUserId: string) =>
  queryOptions({
    queryKey: ["case", id, scope],
    queryFn: ({ signal }) => api<CaseDetail>(`/cases/${id}`, { signal, expectedUserId }),
    ...LIVE,
  });
export const casePeopleQuery = (
  q: string,
  scope: string,
  expectedUserId: string,
  purpose?: "charge",
  offset = 0,
) =>
  queryOptions({
    queryKey: ["case-people", q, scope, purpose ?? "report", expectedUserId, offset],
    queryFn: ({ signal }) =>
      api<CasePerson[]>(`/case-people${queryString({ q, purpose, offset: offset || undefined })}`, {
        signal,
        expectedUserId,
      }),
    gcTime: 0,
    staleTime: 0,
    retry: false,
    enabled: q.length > 1,
  });
export const chargesQuery = (filters: Filters) => listQuery<Charge>("charges", filters);
export const chargeQuery = (id: number) =>
  queryOptions({
    queryKey: ["charge", id],
    queryFn: () => api<ChargeDetail>(`/charges/${id}`),
    ...LIVE,
  });
export const myChargesQuery = queryOptions({
  queryKey: ["my-charges"],
  queryFn: () => api<Charge[]>("/my-charges"),
  staleTime: 300_000,
});
export const compensationsQuery = (filters: Filters) =>
  listQuery<Compensation>("compensations", filters);
export const companyGoodsQuery = (filters: Filters) =>
  listQuery<CompanyGoods>("company-goods", filters);
export const companyGoodsFileQuery = (id: number) =>
  queryOptions({
    queryKey: ["company-goods-file", id],
    queryFn: () => api<CompanyGoodsFile>(`/company-goods/${id}`),
    ...LIVE,
  });

/** وجهة الرحلة والكيس: كل الفروع، لا فروع المستخدم وحدها */
export const branchNamesQuery = queryOptions({
  queryKey: ["branch-names"],
  queryFn: () => api<BranchName[]>("/branch-names"),
  staleTime: 300_000,
});
export const storeWorkQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["store-work", branchId],
    queryFn: () => api<StoreWorkItem[]>(`/store-work${queryString({ branchId })}`),
    ...LIVE,
  });
/** عدد كل قائمة من قوائم الراجع */
export const returnCountsQuery = (branchId: number, size: string) =>
  queryOptions({
    queryKey: ["returns", "counts", branchId, size],
    queryFn: () => api<ReturnCounts>(`/return-counts${queryString({ branchId, size })}`),
    ...LIVE,
  });
/** لمن يذهب ما في القائمة، أو من أين يأتي */
export const returnGroupsQuery = (branchId: number, list: ReturnList, size: string) =>
  queryOptions({
    queryKey: ["returns", "groups", branchId, list, size],
    queryFn: () => api<ReturnGroup[]>(`/return-groups${queryString({ branchId, list, size })}`),
    ...LIVE,
  });
export const returnsQuery = (filters: Filters) => ({
  ...listQuery<ReturnRow, string>("returns", filters),
  ...LIVE,
});
/** كل مسحات الفرع في أيام، من أي عمل كانت */
export const scansQuery = (filters: Filters) => listQuery<ScanRow>("scans", filters);
export const scanRefusalsQuery = (filters: Filters) =>
  queryOptions({
    queryKey: ["scans", "refusals", filters],
    queryFn: ({ signal }) => api<ScanRefusals>(`/scan-refusals${queryString(filters)}`, { signal }),
  });
export const tripQuery = (id: number) =>
  queryOptions({
    queryKey: ["trip", id],
    queryFn: () => api<TripDetail>(`/trips/${id}`),
    ...LIVE,
  });
export const bagsQuery = (branchId: string | number) =>
  queryOptions({
    queryKey: ["bags", branchId],
    queryFn: () => api<Bag[]>(`/bags${queryString({ branchId })}`),
  });
export const scanSessionQuery = (id: number) =>
  queryOptions({
    queryKey: ["scan-session", id],
    queryFn: () => api<ScanSession>(`/scan-sessions/${id}`),
  });
export const waitingQuery = (sessionId: number) =>
  queryOptions({
    queryKey: ["scan-session", sessionId, "waiting"],
    queryFn: () => api<MissingItem[]>(`/scan-sessions/${sessionId}/waiting`),
  });
export const courierRowsQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["courier-rows", branchId],
    queryFn: () => api<CourierRow[]>(`/couriers${queryString({ branchId })}`),
    ...LIVE,
  });
export const courierDayQuery = (courierId: string) =>
  queryOptions({
    queryKey: ["courier-day", courierId],
    queryFn: () => api<CourierDay>(`/couriers/${courierId}/day`),
    ...LIVE,
  });
export const leavesQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["courier-leaves", branchId],
    queryFn: () => api<CourierLeave[]>(`/courier-leaves${queryString({ branchId })}`),
  });
export const dispatchQuery = (branchId: number, day: string) =>
  queryOptions({
    queryKey: ["dispatch", branchId, day],
    queryFn: () => api<Dispatch>(`/dispatch${queryString({ branchId, day })}`),
    ...LIVE,
  });
export const areaCouriersQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["area-couriers", branchId],
    queryFn: () => api<AreaCouriersList>(`/dispatch/areas${queryString({ branchId })}`),
  });
export const branchAlertsQuery = (branchId: number, scope: string, expectedUserId: string) =>
  queryOptions({
    queryKey: ["branch-alerts", branchId, scope],
    queryFn: ({ signal }) =>
      api<BranchAlert[]>(`/branch-alerts${queryString({ branchId })}`, { signal, expectedUserId }),
    ...LIVE,
  });
/** null: أرقام الشركة كلها */
export const workRulesQuery = (branchId: number | null) =>
  queryOptions({
    queryKey: ["work-rules", branchId],
    queryFn: () => api<WorkRulesView>(`/work-rules${queryString({ branchId })}`),
  });
