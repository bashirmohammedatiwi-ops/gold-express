/** قراءات التقارير. لا تتجدد وحدها: من يقارن رقمين لا يتغيران تحت عينه */
import type {
  BoxListItem,
  BoxStatement,
  CallsReport,
  CouriersReport,
  DailyReport,
  EnteredReport,
  MapReport,
  MerchantsReport,
  OutcomesReport,
  PickupsReport,
  Position,
  PositionAccounts,
  ProfitLines,
  ProfitReport,
  RepeatedReport,
  SettlementStatement,
  Settlements,
  StaffReport,
  StagesReport,
  StuckReport,
  TransportReport,
} from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";
import { LIVE } from "./work-queries";

type Filters = Record<string, string>;
/** ما يغيّر معنى صفوف الجدول لا عددها وحده */
const ROWS_OF = ["by", "courierId", "merchantId", "enteredBy"];
/**
 * يبقى الرقم القديم حتى يصل الجديد، إلا إذا صارت الصفوف شيئاً آخر:
 * أسماء المندوبين تحت عنوان «اليوم» خطأ، وقراءتها أياماً توقف الشاشة.
 */
const reportQuery = <Report extends object>(
  name: string,
  filters: Filters,
  expectedUserId?: string,
) => ({
  queryKey: ["reports", name, filters] as const,
  queryFn: () =>
    api<Report>(
      `/reports/${name}${queryString(filters)}`,
      expectedUserId ? { expectedUserId } : undefined,
    ),
  placeholderData: (
    shown: Report | undefined,
    last: { queryKey: readonly [string, string, Filters] } | undefined,
  ) => {
    const before = last?.queryKey[2];
    const isSame = before && ROWS_OF.every((key) => (before[key] || "") === (filters[key] || ""));
    return isSame ? shown : undefined;
  },
});
/** وحده بين التقارير يتحدث وحده: يُترك مفتوحاً على شاشة */
export const mapReportQuery = (filters: Filters) => ({
  ...reportQuery<MapReport>("map", filters),
  ...LIVE,
});
export const dailyReportQuery = (filters: Filters) => ({
  ...reportQuery<DailyReport>("daily", filters),
  placeholderData: undefined,
});
export const stagesReportQuery = (filters: Filters) => reportQuery<StagesReport>("stages", filters);
export const outcomesReportQuery = (filters: Filters) =>
  reportQuery<OutcomesReport>("outcomes", filters);
export const enteredReportQuery = (filters: Filters) =>
  reportQuery<EnteredReport>("entered", filters);
export const stuckReportQuery = (filters: Filters) => reportQuery<StuckReport>("stuck", filters);
export const repeatedReportQuery = (filters: Filters) =>
  reportQuery<RepeatedReport>("repeated", filters);
export const merchantsReportQuery = (filters: Filters) =>
  reportQuery<MerchantsReport>("merchants", filters);
export const couriersReportQuery = (filters: Filters) =>
  reportQuery<CouriersReport>("couriers", filters);
export const pickupsReportQuery = (filters: Filters) =>
  reportQuery<PickupsReport>("pickups", filters);
export const staffReportQuery = (filters: Filters) => reportQuery<StaffReport>("staff", filters);
export const callsReportQuery = (filters: Filters) => reportQuery<CallsReport>("calls", filters);
export const profitsQuery = (filters: Filters, expectedUserId?: string) =>
  reportQuery<ProfitReport>("profits", filters, expectedUserId);
export const profitLinesQuery = (filters: Filters) =>
  reportQuery<ProfitLines>("profits/lines", filters);
export const transportReportQuery = (filters: Filters) =>
  reportQuery<TransportReport>("transport", filters);
export const positionQuery = (day: string, expectedUserId?: string) =>
  reportQuery<Position>("position", { day }, expectedUserId);
export const positionAccountsQuery = (filters: Filters) =>
  reportQuery<PositionAccounts>("position/accounts", filters);
export const settlementsQuery = (filters: Filters, expectedUserId?: string) =>
  reportQuery<Settlements>("settlements", filters, expectedUserId);
export const settlementStatementQuery = (filters: Filters) =>
  reportQuery<SettlementStatement>("settlements/statement", filters);

export const boxesQuery = (filters: Filters) =>
  queryOptions({
    queryKey: ["boxes", filters],
    queryFn: () => api<BoxListItem[]>(`/boxes${queryString(filters)}`),
  });
export const boxStatementQuery = (id: string, filters: Filters) =>
  queryOptions({
    queryKey: ["boxes", id, filters],
    queryFn: () => api<BoxStatement>(`/boxes/${id}/statement${queryString(filters)}`),
  });
