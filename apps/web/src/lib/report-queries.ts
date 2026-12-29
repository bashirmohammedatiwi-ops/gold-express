/** قراءات التقارير. لا تتجدد وحدها: من يقارن رقمين لا يتغيران تحت عينه */
import type {
  EnteredReport,
  MerchantsReport,
  OutcomesReport,
  RepeatedReport,
  StagesReport,
  StuckReport,
} from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";

const reportQuery = <Report extends object>(name: string, filters: Record<string, string>) =>
  queryOptions({
    queryKey: ["reports", name, filters],
    queryFn: () => api<Report>(`/reports/${name}${queryString(filters)}`),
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
