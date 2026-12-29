/** قراءات التقارير. لا تتجدد وحدها: من يقارن رقمين لا يتغيران تحت عينه */
import type { StagesReport } from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";

const reportQuery = <Report extends object>(name: string, filters: Record<string, string>) =>
  queryOptions({
    queryKey: ["reports", name, filters],
    queryFn: () => api<Report>(`/reports/${name}${queryString(filters)}`),
  });
export const stagesReportQuery = (filters: Record<string, string>) =>
  reportQuery<StagesReport>("stages", filters);
