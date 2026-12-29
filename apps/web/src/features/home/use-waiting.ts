import { useInfiniteQuery } from "@tanstack/react-query";
import { formatNumber } from "@/lib/format";
import type { listQuery } from "@/lib/work-queries";
import { type Health, track } from "./decision-health";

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
  health: Health,
  source: { label: string; href: string; closed?: boolean },
  query: ReturnType<typeof listQuery<T, Cursor>>,
  requested: boolean,
  isMine: (item: T) => boolean,
  line?: (item: T) => Line,
  hasTotal = false,
): Waiting | null {
  const enabled = requested && !source.closed;
  const result = useInfiniteQuery({ ...query, enabled, placeholderData: undefined });
  track(health, source.label, enabled, result);
  if (!enabled || result.isError || result.isPaused) return null;
  const page = result.data?.pages[0];
  const more = page?.nextCursor != null;
  if (more && !hasTotal) health.partial.push(source);
  const mine = page?.items.filter(isMine) ?? [];
  if (mine.length === 0) return null;
  return {
    count: `${formatNumber(mine.length)}${more ? "+" : ""}`,
    first: line ? mine.slice(0, FIRST).map(line) : [],
  };
}
