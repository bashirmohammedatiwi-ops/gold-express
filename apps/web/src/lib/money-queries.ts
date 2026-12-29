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

export const deskQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["cash-desk", branchId],
    queryFn: () => api<DeskRow[]>(`/cash-desk${queryString({ branchId })}`),
    ...LIVE,
  });
export const closingQuery = (id: number) =>
  queryOptions({
    queryKey: ["cash-closing", id],
    queryFn: () => api<CashClosing>(`/cash-closings/${id}`),
    ...LIVE,
  });

export const courierPayQuery = (courierId: string) =>
  queryOptions({
    queryKey: ["courier-pay", courierId],
    queryFn: () => api<CourierPay>(`/couriers/${courierId}/pay`),
  });

export const payoutsQuery = (filters: Filters) => listQuery<Payout>("payouts", filters);
export const payoutQuery = (id: number) =>
  queryOptions({
    queryKey: ["payout", id],
    queryFn: () => api<PayoutDetail>(`/payouts/${id}`),
    ...LIVE,
  });
export const payoutCountsQuery = (branchId: string | number) =>
  queryOptions({
    queryKey: ["payouts", "counts", branchId],
    queryFn: () =>
      api<Record<"review" | "approve" | "hand", number>>(
        `/payout-counts${queryString({ branchId })}`,
      ),
    ...LIVE,
  });
export const payableQuery = (branchId: number, q: string) =>
  queryOptions({
    queryKey: ["payable", branchId, q],
    queryFn: () => api<Payable[]>(`/payable-merchants${queryString({ branchId, q })}`),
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

export const transfersQuery = (filters: Filters) => listQuery<Transfer>("cash-transfers", filters);
export const transferQuery = (id: number) =>
  queryOptions({
    queryKey: ["cash-transfer", id],
    queryFn: () => api<TransferDetail>(`/cash-transfers/${id}`),
    ...LIVE,
  });
export const remitPlanQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["remit-plan", branchId],
    queryFn: () => api<RemitPlan>(`/remit-plan${queryString({ branchId })}`),
    ...LIVE,
  });

export const remitBranchesQuery = queryOptions({
  queryKey: ["remit-branches"],
  queryFn: () => api<RemitBranch[]>("/remit-branches"),
  ...LIVE,
});

export const cashColleaguesQuery = queryOptions({
  queryKey: ["cash-handovers", "receivers"],
  queryFn: () => api<{ id: string; name: string }[]>("/cash-handovers/receivers"),
});
export const cashLineQuery = (branchId: string | number) =>
  queryOptions({
    queryKey: ["cash-line", branchId],
    queryFn: () => api<CashStop[]>(`/cash-line${queryString({ branchId })}`),
    ...LIVE,
  });

export const boxChecksQuery = (filters: Filters) => listQuery<BoxCheck>("box-checks", filters);
export const boxWitnessQuery = queryOptions({
  queryKey: ["box-checks", "witness"],
  queryFn: () => api<BoxCheck[]>("/box-witness"),
  ...LIVE,
});
export const oldCashQuery = queryOptions({
  queryKey: ["box-checks", "old-cash"],
  queryFn: () => api<OldCash[]>("/old-cash"),
});
export const boxFlagsQuery = (filters: Filters) => listQuery<BoxFlag>("box-flags", filters);
export const boxMovesQuery = (filters: Filters) => listQuery<BoxMove>("box-moves", filters);
export const branchDayQuery = (branchId: number) =>
  queryOptions({
    queryKey: ["branch-day", branchId],
    queryFn: () => api<BranchDayNow>(`/branch-day${queryString({ branchId })}`),
    ...LIVE,
  });
export const branchDaysQuery = (filters: Filters) => listQuery<BranchDay>("branch-days", filters);
export const expensesQuery = (filters: Filters) => listQuery<Expense>("expenses", filters);
export const expenseSumsQuery = (filters: Filters) =>
  queryOptions({
    queryKey: ["expenses", "sums", filters],
    queryFn: () => api<ExpenseSums>(`/expenses/sums${queryString(filters)}`),
  });
export const officialFeesQuery = queryOptions({
  queryKey: ["official-fees"],
  queryFn: () => api<OfficialFees>("/official-fees"),
});
export const ledgerChecksQuery = queryOptions({
  queryKey: ["ledger-checks"],
  queryFn: () => api<LedgerCheck[]>("/ledger-checks"),
});
