import { useInfiniteQuery } from "@tanstack/react-query";
import { formatNumber } from "@/lib/format";
import type { listQuery } from "@/lib/work-queries";

/** كم في أول صفحة ينتظر هذا المستخدم. «+» تعني أن بعدها غيرها */
export function useWaiting<T>(
  query: ReturnType<typeof listQuery<T>>,
  enabled: boolean,
  isMine: (item: T) => boolean,
): string | null {
  const [page] = useInfiniteQuery({ ...query, enabled }).data?.pages ?? [];
  const count = page?.items.filter(isMine).length ?? 0;
  return count === 0 ? null : `${formatNumber(count)}${page?.nextCursor ? "+" : ""}`;
}
