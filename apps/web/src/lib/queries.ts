import type {
  ActivationPage,
  AgreementCounts,
  AgreementFile,
  AgreementList,
  Area,
  AssistantReviews,
  AssistantSettings,
  AuditList,
  Branch,
  BranchBoard,
  BranchCourier,
  BranchNeeds,
  CustomerCardSettings,
  FloorRequest,
  GoodsAsked,
  Me,
  MerchantActivity,
  MerchantApprovals,
  MerchantCard,
  MerchantFile,
  MerchantKey,
  MerchantList,
  MerchantMember,
  MerchantPartner,
  MerchantPlaces,
  MergePreview,
  OptionalModule,
  Overview,
  PartnerCommissions,
  PartnerLink,
  PhoneClash,
  Price,
  PriceFloor,
  PriceList,
  PriceRequest,
  Reason,
  Region,
  Role,
  SavedSearch,
  SecurityEvent,
  SessionInfo,
  Shares,
  Shipment,
  ShipmentList,
  ShipmentTotals,
  Station,
  UserList,
  WaitingCommission,
} from "@dahab/shared";
import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, queryString, workAs } from "./api";
import { forgetSaved } from "./unsaved";
import { listQuery } from "./work-queries";

/** عمر ما لا يتغير أثناء العمل عليه: أسماء الفروع والأقسام. كل حفظ يجدده على أي حال */
export const RARELY = 60_000;

/** ما يختار منه من يسجل نتيجة زيارة، والمخفي منها أيضاً */
export const reasonsQuery = queryOptions({
  queryKey: ["reasons"],
  queryFn: () => api<Reason[]>("/reasons"),
  staleTime: RARELY,
});
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async () => {
    const me = await api<Me>("/auth/me");
    // قبل أن تطلب أي شاشة شيئاً
    workAs(me.cover?.id ?? null);
    return me;
  },
  staleTime: RARELY,
});
type DayFilters = { regionId?: string; branchId?: string | number; day?: string };
/** بلا فلتر: كل ما في نطاق المستخدم اليوم. تتجدد وحدها لأن اللوحة تبقى مفتوحة طول اليوم */
export const overviewQuery = (filters: DayFilters = {}) =>
  queryOptions({
    queryKey: ["overview", filters],
    queryFn: () => api<Overview>(`/overview${queryString(filters)}`),
    refetchInterval: 60_000,
  });
export const branchBoardQuery = (
  filters: DayFilters & { q?: string; show?: string; page: string | number; size: number },
) =>
  queryOptions({
    queryKey: ["overview", "branches", filters],
    queryFn: () => api<BranchBoard>(`/overview/branches${queryString(filters)}`),
    refetchInterval: 60_000,
  });
export const couriersQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["couriers", branchId],
    queryFn: () => api<BranchCourier[]>(`/branches/${branchId}/couriers`),
    refetchInterval: 60_000,
  });
export const stationsQuery = queryOptions({
  queryKey: ["stations"],
  queryFn: () => api<Station[]>("/stations"),
});
export const areasQuery = queryOptions({
  queryKey: ["areas"],
  queryFn: () => api<Area[]>("/areas"),
  staleTime: 300_000,
});
export const modulesQuery = queryOptions({
  queryKey: ["modules"],
  queryFn: () => api<OptionalModule[]>("/modules"),
  staleTime: RARELY,
});
/** قسم يظهر في شاشات غيره ما دام يعمل */
export const useModuleIsOn = (wanted: string): boolean =>
  useQuery(modulesQuery).data?.some(({ name, isOn }) => name === wanted && isOn) ?? false;
export const assistantSettingsQuery = queryOptions({
  queryKey: ["assistant-settings"],
  queryFn: () => api<AssistantSettings>("/assistant/settings"),
});
export const assistantReviewsQuery = queryOptions({
  queryKey: ["assistant-reviews"],
  queryFn: () => api<AssistantReviews>("/assistant/reviews"),
});
export const cardSettingsQuery = queryOptions({
  queryKey: ["customer-card-settings"],
  queryFn: () => api<CustomerCardSettings>("/customer-card/settings"),
});
export const priceListsQuery = queryOptions({
  queryKey: ["price-lists"],
  queryFn: () => api<PriceList[]>("/price-lists"),
});
export const priceRequestsQuery = queryOptions({
  queryKey: ["price-requests"],
  queryFn: () => api<PriceRequest[]>("/price-requests"),
});
/** null: السعر العام */
export const pricesQuery = (priceListId: number | null) =>
  queryOptions({
    queryKey: ["prices", priceListId],
    queryFn: () => api<Price[]>(`/prices${queryString({ priceListId })}`),
  });
export const priceFloorsQuery = queryOptions({
  queryKey: ["price-floors"],
  queryFn: () => api<PriceFloor[]>("/price-floors"),
});
export const floorRequestsQuery = queryOptions({
  queryKey: ["floor-requests"],
  queryFn: () => api<FloorRequest[]>("/floor-requests"),
});
export const agreementCountsQuery = queryOptions({
  queryKey: ["agreements", "counts"],
  queryFn: () => api<AgreementCounts>("/agreements/counts"),
});
export const agreementQuery = (id: number) =>
  queryOptions({
    queryKey: ["agreement", id],
    queryFn: () => api<AgreementFile>(`/agreements/${id}`),
  });
export const rolesQuery = queryOptions({
  queryKey: ["roles"],
  queryFn: () => api<Role[]>("/roles"),
  staleTime: 300_000,
});
export const sharesQuery = queryOptions({
  queryKey: ["fee-shares"],
  queryFn: () => api<Shares[]>("/fee-shares"),
});
export const shipmentQuery = (number: string) =>
  queryOptions({
    queryKey: ["shipment", number],
    queryFn: () => api<Shipment>(`/shipments/${number}`),
  });
/** ما يطلبه فرع المصدر من البضاعة قبل أن تُحفظ شحنتها */
export const goodsAskedQuery = (merchantId: number, storeId: number | null) =>
  queryOptions({
    queryKey: ["goods-asked", merchantId, storeId],
    queryFn: () => api<GoodsAsked>(`/shipments/asked${queryString({ merchantId, storeId })}`),
    staleTime: RARELY,
    retry: false,
  });
export const branchesQuery = queryOptions({
  queryKey: ["branches"],
  queryFn: () => api<Branch[]>("/branches"),
  staleTime: RARELY,
});
/** ما ينقص فرعاً حتى يعمل. يُضاف من شاشات أخرى، فلا يُعرض قديمه */
export const branchNeedsQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["branches", branchId, "needs"],
    queryFn: () => api<BranchNeeds>(`/branches/${branchId}/needs`),
  });
export const regionsQuery = queryOptions({
  queryKey: ["regions"],
  queryFn: () => api<Region[]>("/regions"),
  staleTime: RARELY,
});
export const sessionsQuery = queryOptions({
  queryKey: ["sessions"],
  queryFn: () => api<SessionInfo[]>("/auth/sessions"),
});

export const securityQuery = queryOptions({
  queryKey: ["security"],
  queryFn: () => api<SecurityEvent[]>("/auth/security"),
});
export const merchantQuery = (id: number) =>
  queryOptions({
    queryKey: ["merchant", id],
    queryFn: () => api<MerchantFile>(`/merchants/${id}`),
  });
export const merchantActivityQuery = (id: number) =>
  queryOptions({
    queryKey: ["merchant", id, "activity"],
    queryFn: () => api<MerchantActivity>(`/merchants/${id}/activity`),
  });
export const merchantTeamQuery = (id: number) =>
  queryOptions({
    queryKey: ["merchant", id, "team"],
    queryFn: () => api<MerchantMember[]>(`/merchants/${id}/team`),
  });
export const merchantKeysQuery = (id: number) =>
  queryOptions({
    queryKey: ["merchant", id, "keys"],
    queryFn: () => api<MerchantKey[]>(`/merchants/${id}/keys`),
  });
export const merchantCardQuery = (id: number) =>
  queryOptions({
    queryKey: ["merchant", id, "customer-card"],
    queryFn: () => api<MerchantCard>(`/merchants/${id}/customer-card`),
  });
export const partnerQuery = (merchantId: number) =>
  queryOptions({
    queryKey: ["merchant", merchantId, "partner"],
    queryFn: () => api<MerchantPartner>(`/merchants/${merchantId}/partner`),
  });
export const partnerCommissionsQuery = (merchantId: number) =>
  queryOptions({
    queryKey: ["merchant", merchantId, "partner", "commissions"],
    queryFn: () => api<PartnerCommissions>(`/merchants/${merchantId}/partner/commissions`),
  });
export const waitingCommissionsQuery = queryOptions({
  queryKey: ["waiting-commissions"],
  queryFn: () => api<WaitingCommission[]>("/partner-commissions/waiting"),
});
export const partnerLinksQuery = (merchantId: number) =>
  listQuery<PartnerLink>(`merchants/${merchantId}/partner/merchants`, {});
export const activationQuery = (merchantId: number) =>
  queryOptions({
    queryKey: ["merchant", merchantId, "activation"],
    queryFn: () => api<ActivationPage>(`/merchants/${merchantId}/activation`),
  });
export const merchantApprovalsQuery = queryOptions({
  queryKey: ["merchant-approvals"],
  queryFn: () => api<MerchantApprovals>("/merchant-approvals"),
});
export const phoneClashesQuery = queryOptions({
  queryKey: ["phone-clashes"],
  queryFn: () => api<PhoneClash[]>("/phone-clashes"),
});

type Filters = Partial<Record<string, string>>;
export const usersQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["users", filters],
    queryFn: ({ pageParam }) =>
      api<UserList>(`/users${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
export const staffNameQuery = (id: string) =>
  queryOptions({
    queryKey: ["staff-name", id],
    queryFn: async () =>
      (await api<UserList>(`/users${queryString({ id })}`)).items[0]?.fullName ?? null,
    staleTime: RARELY,
  });
export const shipmentsQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["shipments", filters],
    queryFn: ({ pageParam, signal }) =>
      api<ShipmentList>(`/shipments${queryString({ ...filters, cursor: pageParam })}`, { signal }),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });
export const shipmentTotalsQuery = (filters: Filters) =>
  queryOptions({
    queryKey: ["shipments", "totals", filters],
    queryFn: ({ signal }) =>
      api<ShipmentTotals>(`/shipments/totals${queryString(filters)}`, { signal }),
  });
export const savedSearchesQuery = queryOptions({
  queryKey: ["saved-searches"],
  queryFn: () => api<SavedSearch[]>("/saved-searches"),
  staleTime: 300_000,
});
export const merchantsQuery = (filters: Filters, expectedUserId?: string) =>
  infiniteQueryOptions({
    queryKey: ["merchants", filters],
    queryFn: ({ pageParam, signal }) =>
      api<MerchantList>(`/merchants${queryString({ ...filters, cursor: pageParam })}`, {
        signal,
        ...(expectedUserId && { expectedUserId }),
      }),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });
export const merchantPlacesQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["merchants", "places", filters],
    queryFn: ({ pageParam }) =>
      api<MerchantPlaces>(`/merchant-places${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
export const mergePreviewQuery = (intoId: number, fromId: number) =>
  queryOptions({
    queryKey: ["merchant", intoId, "merge", fromId],
    queryFn: () => api<MergePreview>(`/merchants/${intoId}/merge?fromId=${fromId}`),
  });
export const agreementsQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["agreements", filters],
    queryFn: ({ pageParam }) =>
      api<AgreementList>(`/agreements${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });
export const auditQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["audit", filters],
    queryFn: ({ pageParam }) =>
      api<AuditList>(`/audit${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });

/** كل ما داخل اللوحة لا يُعرض قبل تحميل المستخدم، لذلك هو موجود دائماً هنا */
export function useMe(): Me["user"] {
  const { data } = useQuery(meQuery);
  if (!data) throw new Error("useMe is only for screens inside the dashboard");
  return data.user;
}

/** ينفذ التعديل ثم يحدّث كل ما هو معروض */
export function useSave<Input, Output>(save: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: () => {
      forgetSaved();
      return client.invalidateQueries();
    },
  });
}
