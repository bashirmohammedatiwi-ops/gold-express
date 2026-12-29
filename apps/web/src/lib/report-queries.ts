/** قراءات التقارير. لا تتجدد وحدها: من يقارن رقمين لا يتغيران تحت عينه */
import type {
  CallsReport,
  CouriersReport,
  EnteredReport,
  MapReport,
  MerchantsReport,
  OutcomesReport,
  PickupsReport,
  RepeatedReport,
  StaffReport,
  StagesReport,
  StuckReport,
} from "@dahab/shared";
import { api, queryString } from "./api";
import { LIVE } from "./work-queries";

/** ما يغيّر معنى صفوف الجدول لا عددها وحده */
const ROWS_OF = ["by", "courierId", "merchantId", "enteredBy"];
/**
 * يبقى الرقم القديم حتى يصل الجديد، إلا إذا صارت الصفوف شيئاً آخر:
 * أسماء المندوبين تحت عنوان «اليوم» خطأ، وقراءتها أياماً توقف الشاشة.
 */
const reportQuery = <Report extends object>(name: string, filters: Record<string, string>) => ({
  queryKey: ["reports", name, filters] as const,
  queryFn: () => api<Report>(`/reports/${name}${queryString(filters)}`),
  placeholderData: (
    shown: Report | undefined,
    last: { queryKey: readonly [string, string, Record<string, string>] } | undefined,
  ) => {
    const before = last?.queryKey[2];
    const isSame = before && ROWS_OF.every((key) => (before[key] || "") === (filters[key] || ""));
    return isSame ? shown : undefined;
  },
});
/** وحده بين التقارير يتحدث وحده: يُترك مفتوحاً على شاشة */
export const mapReportQuery = (filters: Record<string, string>) => ({
  ...reportQuery<MapReport>("map", filters),
  ...LIVE,
});
export const stagesReportQuery = (filters: Record<string, string>) =>
  reportQuery<StagesReport>("stages", filters);
export const outcomesReportQuery = (filters: Record<string, string>) =>
  reportQuery<OutcomesReport>("outcomes", filters);
export const enteredReportQuery = (filters: Record<string, string>) =>
  reportQuery<EnteredReport>("entered", filters);
export const stuckReportQuery = (filters: Record<string, string>) =>
  reportQuery<StuckReport>("stuck", filters);
export const repeatedReportQuery = (filters: Record<string, string>) =>
  reportQuery<RepeatedReport>("repeated", filters);
export const merchantsReportQuery = (filters: Record<string, string>) =>
  reportQuery<MerchantsReport>("merchants", filters);
export const couriersReportQuery = (filters: Record<string, string>) =>
  reportQuery<CouriersReport>("couriers", filters);
export const pickupsReportQuery = (filters: Record<string, string>) =>
  reportQuery<PickupsReport>("pickups", filters);
export const staffReportQuery = (filters: Record<string, string>) =>
  reportQuery<StaffReport>("staff", filters);
export const callsReportQuery = (filters: Record<string, string>) =>
  reportQuery<CallsReport>("calls", filters);
