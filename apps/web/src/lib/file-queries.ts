/** الملفات المنزّلة: ما يخص المستخدم، وما ينتظر موافقته، وسجل الكل للمدقق */
import type { ExportFile, ExportRecord } from "@dahab/shared";
import { type Filters, LIVE, listQuery } from "./work-queries";

/** يتابع الملف حتى يجهز، ثم يهدأ */
const WHILE_PREPARING = 3000;

export const myFilesQuery = {
  ...listQuery<ExportFile>("export-files", {}),
  refetchInterval: (query: {
    state: { data?: { pages: { items: ExportFile[] }[] } | undefined };
  }) =>
    query.state.data?.pages.some(({ items }) => items.some(({ state }) => state === "preparing"))
      ? WHILE_PREPARING
      : false,
} as const;
export const exportRequestsQuery = { ...listQuery<ExportRecord>("export-requests", {}), ...LIVE };
export const downloadsQuery = (filters: Filters) => listQuery<ExportRecord>("downloads", filters);
