/** قراءات المال. تتجدد وحدها لأن المحاسب والمدير يعملان على الشيء نفسه */
import type {
  Advance,
  AdvanceDetail,
  BoxCheck,
  BoxFlag,
  BoxMove,
  BranchDay,
  BranchDayNow,
  CashClosing,
  CashStop,
  CompanyLimit,
  CourierPay,
  DeskRow,
  Due,
  EarlyPay,
  Expense,
  ExpenseSums,
  LedgerCheck,
  MerchantAdvance,
  MerchantBalance,
  MerchantEarlyPay,
  OfficialFees,
  OldCash,
  Payable,
  Payout,
  PayoutDetail,
  RemitBranch,
  RemitPlan,
  Transfer,
  TransferDetail,
} from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";
import { type Filters, LIVE, listQuery } from "./work-queries";

type Reader = { scope: string; expectedUserId: string };

export const deskQuery = (branchId: number, { scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["cash-desk", branchId, scope],
    queryFn: ({ signal }) =>
      api<DeskRow[]>(`/cash-desk${queryString({ branchId })}`, { expectedUserId, signal }),
    ...LIVE,
    enabled: !!scope,
    gcTime: 0,
    retry: false,
  });
export const closingQuery = (id: number, { scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["cash-closing", id, scope],
    queryFn: ({ signal }) => api<CashClosing>(`/cash-closings/${id}`, { expectedUserId, signal }),
    ...LIVE,
    enabled: !!scope,
    gcTime: 0,
    retry: false,
  });

export const courierPayQuery = (courierId: string) =>
  queryOptions({
    queryKey: ["courier-pay", courierId],
    queryFn: () => api<CourierPay>(`/couriers/${courierId}/pay`),
  });

export const payoutsQuery = (filters: Filters, reader?: Reader) =>
  listQuery<Payout>("payouts", filters, reader?.scope, reader?.expectedUserId);
export const payoutQuery = (id: number, { scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["payout", id, scope],
    queryFn: ({ signal }) => api<PayoutDetail>(`/payouts/${id}`, { expectedUserId, signal }),
    ...LIVE,
    enabled: !!scope,
    gcTime: 0,
    retry: false,
  });
export const payoutCountsQuery = (branchId: string | number, reader?: Reader) =>
  queryOptions({
    queryKey: ["payouts", "counts", branchId, reader?.scope],
    queryFn: () =>
      api<Record<"review" | "approve" | "hand", number>>(
        `/payout-counts${queryString({ branchId })}`,
        reader ? { expectedUserId: reader.expectedUserId } : undefined,
      ),
    ...LIVE,
  });
export const payableQuery = (branchId: number, q: string, { scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["payable", branchId, q, scope],
    queryFn: ({ signal }) =>
      api<Payable[]>(`/payable-merchants${queryString({ branchId, q })}`, {
        signal,
        expectedUserId,
      }),
    enabled: !!scope,
    gcTime: 0,
    retry: false,
    staleTime: 0,
  });
export const balanceQuery = (merchantId: number) =>
  queryOptions({
    queryKey: ["merchant", merchantId, "balance"],
    queryFn: () => api<MerchantBalance>(`/merchants/${merchantId}/balance`),
  });
export const duesQuery = (merchantId: number, filters: Filters) =>
  listQuery<Due>(`merchants/${merchantId}/dues`, filters);
export const merchantEarlyPayQuery = (merchantId: number) =>
  queryOptions({
    queryKey: ["merchant", merchantId, "early-pay"],
    queryFn: () => api<MerchantEarlyPay>(`/merchants/${merchantId}/early-pay`),
  });

export const earlyPaysQuery = (filters: Filters) => listQuery<EarlyPay>("early-pays", filters);
export const companyLimitQuery = (path: "early-pay-limit" | "advance-limit") =>
  queryOptions({ queryKey: [path], queryFn: () => api<CompanyLimit>(`/${path}`) });

export const advancesQuery = (filters: Filters) => listQuery<Advance>("advances", filters);
export const advanceQuery = (id: number) =>
  queryOptions({
    queryKey: ["advance", id],
    queryFn: () => api<AdvanceDetail>(`/advances/${id}`),
    ...LIVE,
  });
export const merchantAdvanceQuery = (merchantId: number) =>
  queryOptions({
    queryKey: ["merchant", merchantId, "advance"],
    queryFn: () => api<MerchantAdvance>(`/merchants/${merchantId}/advance`),
  });

export const transfersQuery = (filters: Filters, reader?: Reader) =>
  listQuery<Transfer>("cash-transfers", filters, reader?.scope, reader?.expectedUserId);
export const transferQuery = (id: number, { scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["cash-transfer", id, scope],
    queryFn: ({ signal }) =>
      api<TransferDetail>(`/cash-transfers/${id}`, { expectedUserId, signal }),
    ...LIVE,
    enabled: !!scope,
    gcTime: 0,
    retry: false,
  });
export const remitPlanQuery = (branchId: number, reader?: Reader) =>
  queryOptions({
    queryKey: ["remit-plan", branchId, reader?.scope],
    queryFn: () =>
      api<RemitPlan>(
        `/remit-plan${queryString({ branchId })}`,
        reader ? { expectedUserId: reader.expectedUserId } : undefined,
      ),
    ...LIVE,
  });

export const remitBranchesQuery = ({ scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["remit-branches", scope],
    enabled: !!scope,
    gcTime: 0,
    queryFn: () => api<RemitBranch[]>("/remit-branches", { expectedUserId }),
    ...LIVE,
  });

export const cashColleaguesQuery = ({ scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["cash-handovers", "receivers", scope],
    enabled: !!scope,
    gcTime: 0,
    queryFn: () =>
      api<{ id: string; name: string }[]>("/cash-handovers/receivers", { expectedUserId }),
  });
export const cashLineQuery = (branchId: string | number, { scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["cash-line", branchId, scope],
    queryFn: ({ signal }) =>
      api<CashStop[]>(`/cash-line${queryString({ branchId })}`, { expectedUserId, signal }),
    ...LIVE,
    enabled: !!scope,
    gcTime: 0,
    retry: false,
  });

export const boxChecksQuery = (filters: Filters, { scope, expectedUserId }: Reader) => ({
  ...listQuery<BoxCheck>("box-checks", filters, scope, expectedUserId),
  enabled: !!scope,
  gcTime: 0,
  retry: false,
});
export const boxWitnessQuery = ({ scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["box-checks", "witness", scope],
    gcTime: 0,
    queryFn: () => api<BoxCheck[]>("/box-witness", { expectedUserId }),
    ...LIVE,
  });
export const oldCashQuery = ({ scope, expectedUserId }: Reader) =>
  queryOptions({
    enabled: !!scope,
    gcTime: 0,
    retry: false,
    queryKey: ["box-checks", "old-cash", scope],
    queryFn: ({ signal }) => api<OldCash[]>("/old-cash", { signal, expectedUserId }),
  });
export const boxFlagsQuery = (filters: Filters, { scope, expectedUserId }: Reader) => ({
  ...listQuery<BoxFlag>("box-flags", filters, scope, expectedUserId),
  enabled: !!scope,
  gcTime: 0,
  retry: false,
});
export const boxMovesQuery = (filters: Filters, { scope, expectedUserId }: Reader) => ({
  ...listQuery<BoxMove>("box-moves", filters, scope, expectedUserId),
  enabled: !!scope,
  gcTime: 0,
  retry: false,
});
export const branchDayQuery = (branchId: number, { scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["branch-day", branchId, scope],
    queryFn: ({ signal }) =>
      api<BranchDayNow>(`/branch-day${queryString({ branchId })}`, { expectedUserId, signal }),
    ...LIVE,
    enabled: !!scope,
    gcTime: 0,
    retry: false,
  });
export const branchDaysQuery = (filters: Filters, { scope, expectedUserId }: Reader) =>
  listQuery<BranchDay>("branch-days", filters, scope, expectedUserId);
export const expensesQuery = (filters: Filters) => listQuery<Expense>("expenses", filters);
export const expenseSumsQuery = (filters: Filters) =>
  queryOptions({
    queryKey: ["expenses", "sums", filters],
    queryFn: () => api<ExpenseSums>(`/expenses/sums${queryString(filters)}`),
  });
export const officialFeesQuery = ({ scope, expectedUserId }: Reader) =>
  queryOptions({
    queryKey: ["official-fees", scope],
    enabled: !!scope,
    gcTime: 0,
    queryFn: () => api<OfficialFees>("/official-fees", { expectedUserId }),
  });
export const ledgerChecksQuery = queryOptions({
  queryKey: ["ledger-checks"],
  queryFn: () => api<LedgerCheck[]>("/ledger-checks"),
});
