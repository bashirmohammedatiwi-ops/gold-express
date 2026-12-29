/** قراءات التقارير. لا تتجدد وحدها: من يقارن رقمين لا يتغيران تحت عينه */
import type {
  BoxListItem,
  BoxStatement,
  Position,
  PositionAccounts,
  ProfitLines,
  ProfitReport,
  SettlementStatement,
  Settlements,
  StagesReport,
} from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";

type Filters = Record<string, string>;
const reportQuery = <Report extends object>(name: string, filters: Filters) =>
  queryOptions({
    queryKey: ["reports", name, filters],
    queryFn: () => api<Report>(`/reports/${name}${queryString(filters)}`),
  });
export const stagesReportQuery = (filters: Filters) => reportQuery<StagesReport>("stages", filters);
export const profitsQuery = (filters: Filters) => reportQuery<ProfitReport>("profits", filters);
export const profitLinesQuery = (filters: Filters) =>
  reportQuery<ProfitLines>("profits/lines", filters);
export const positionQuery = (day: string) => reportQuery<Position>("position", { day });
export const positionAccountsQuery = (filters: Filters) =>
  reportQuery<PositionAccounts>("position/accounts", filters);
export const settlementsQuery = (filters: Filters) =>
  reportQuery<Settlements>("settlements", filters);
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
