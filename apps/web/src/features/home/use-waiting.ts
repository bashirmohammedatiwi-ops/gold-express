import { useInfiniteQuery } from "@tanstack/react-query";
import { formatNumber } from "@/lib/format";
import type { listQuery } from "@/lib/work-queries";

/** ما هو، وكم أو متى */
export type Line = readonly [label: string, value: string];
export interface Waiting {
  /** «+» تعني أن بعد أول صفحة غيرها */
  count: string;
  first: Line[];
}
const FIRST = 3;

/** كم في أول صفحة ينتظر هذا المستخدم، وأول ثلاثة منه */
export function useWaiting<T, Cursor extends number | string = number>(
  query: ReturnType<typeof listQuery<T, Cursor>>,
  enabled: boolean,
  isMine: (item: T) => boolean,
  line?: (item: T) => Line,
): Waiting | null {
  const [page] = useInfiniteQuery({ ...query, enabled }).data?.pages ?? [];
  if (!enabled) return null;
  const mine = page?.items.filter(isMine) ?? [];
  if (mine.length === 0) return null;
  return {
    count: `${formatNumber(mine.length)}${page?.nextCursor ? "+" : ""}`,
    first: line ? mine.slice(0, FIRST).map(line) : [],
  };
}
