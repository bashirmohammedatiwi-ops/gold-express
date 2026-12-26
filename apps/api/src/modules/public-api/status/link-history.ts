/** حال خدمة الربط الآن وفي الشهر الماضي، من مجموع كل دقيقة */
import {
  type ApiStatus,
  isoDayOf,
  LINK_STATE_LABELS,
  LINK_STATES,
  type LinkCounts,
  type LinkState,
  linkStateOf,
  STATUS_DAYS,
} from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Db, Tx } from "../../../db/client.ts";

const MINUTE = 60_000;
const DAY = 86_400_000;
/** الحال الآن من آخر دقائق اكتملت، فلا يتقلب مع كل طلب */
const NOW_MINUTES = 5;
/** دقيقة واحدة قد تغيب عند نشر نسخة جديدة */
const SHORTEST = 2 * MINUTE;
/** ما بينهما أقل من هذا عطل واحد */
const SAME_WITHIN = 5 * MINUTE;
const MOST_INCIDENTS = 20;

interface Span {
  state: LinkState;
  since: number;
  until: number;
}
interface Kept {
  /** أول دقيقة كُتبت */
  first: number;
  spans: Span[];
  now: LinkState;
}

const dayStart = (at: number) => Date.parse(`${isoDayOf(new Date(at))}T00:00:00+03:00`);
/** وقت من القاعدة بأجزاء الثانية كما يعدّها الكود */
const MS = (time: string) => sql.raw(`(extract(epoch from ${time}) * 1000)::float8`);
const worst = (a: LinkState, b: LinkState): LinkState =>
  LINK_STATES.indexOf(a) > LINK_STATES.indexOf(b) ? a : b;

export async function readStatus(db: Db, lang: "ar" | "en", now = Date.now()): Promise<ApiStatus> {
  const { first, spans, now: state } = await db.asSystem((tx) => readKept(tx, now));
  const incidents = joined(spans).filter(({ since, until }) => until - since >= SHORTEST);
  return {
    ...{ state, state_text: LINK_STATE_LABELS[state][lang] },
    checked_at: new Date(now).toISOString(),
    days: daysOf(first, now, spans, incidents),
    incidents: incidents
      .toReversed()
      .slice(0, MOST_INCIDENTS)
      .map(({ since, until, ...rest }) => ({
        ...{ state: rest.state, since: new Date(since).toISOString() },
        until: state !== "ok" && now - until < SAME_WITHIN ? null : new Date(until).toISOString(),
      })),
  };
}

async function readKept(tx: Tx, now: number): Promise<Kept> {
  const since = new Date(dayStart(now) - (STATUS_DAYS - 1) * DAY).toISOString();
  const { rows: ends } = await tx.execute<{ first: number | null; last: number | null }>(sql`
    select ${MS("min(at)")} as first, ${MS("max(at)")} as last from link_minutes where at >= ${since}`);
  const first = ends[0]?.first ?? now;
  const last = ends[0]?.last ?? now;
  const { rows: gaps } = await tx.execute<{ at: number; next: number }>(sql`
    select ${MS("at")} as at, ${MS("next")} as next from (
      select at, lead(at) over (order by at) as next from link_minutes where at >= ${since}) m
    where next - at > interval '1 minute'`);
  const { rows: troubled } = await tx.execute<Minute>(sql`
    select ${MS("at")} as at, requests, failed, slow, is_late as "isLate",
      failed_for as "failedFor", slow_for as "slowFor" from link_minutes
    where at >= ${since} and (failed > 0 or slow > 0 or is_late) order by at`);
  const { rows: recent } = await tx.execute<Counts>(sql`
    with last as (select * from link_minutes
      where at >= ${new Date(now - (NOW_MINUTES + 1) * MINUTE).toISOString()})
    select coalesce(sum(requests), 0)::int as requests, coalesce(sum(failed), 0)::int as failed,
      coalesce(sum(slow), 0)::int as slow, coalesce(bool_or(is_late), false) as "isLate",
      array(select distinct unnest(failed_for) from last) as "failedFor",
      array(select distinct unnest(slow_for) from last) as "slowFor"
    from last`);
  const [counts] = recent;
  const isSilent = now - last > SHORTEST + MINUTE;
  const down = (from: number, until: number): Span => ({ state: "down", since: from, until });
  return {
    first,
    spans: [
      ...gaps.map(({ at, next }) => down(at + MINUTE, next)),
      ...troubled.map(({ at, ...minute }) => ({
        ...{ state: linkStateOf(minute), since: at, until: at + MINUTE },
      })),
      ...(isSilent ? [down(last + MINUTE, now)] : []),
    ]
      .filter(({ state }) => state !== "ok")
      .sort((a, b) => a.since - b.since),
    now: isSilent || !counts ? "down" : linkStateOf(counts),
  };
}
type Counts = Pick<LinkCounts, keyof LinkCounts>;
type Minute = Counts & { at: number };

/** دقائق متقاربة عطل واحد، وحاله أشدها */
function joined(spans: readonly Span[]): Span[] {
  const found: Span[] = [];
  for (const span of spans) {
    const before = found.at(-1);
    if (before && span.since - before.until <= SAME_WITHIN) {
      before.until = Math.max(before.until, span.until);
      before.state = worst(before.state, span.state);
    } else {
      found.push({ ...span });
    }
  }
  return found;
}

function daysOf(
  first: number,
  now: number,
  spans: readonly Span[],
  incidents: readonly Span[],
): ApiStatus["days"] {
  const days: ApiStatus["days"] = [];
  for (let start = dayStart(first); start < now; start += DAY) {
    const from = Math.max(start, first);
    const to = Math.min(start + DAY, now);
    const within = ({ since, until }: Span) =>
      Math.max(0, Math.min(until, to) - Math.max(since, from));
    const downFor = spans
      .filter(({ state }) => state === "down")
      .reduce((sum, span) => sum + within(span), 0);
    days.push({
      date: isoDayOf(new Date(start)),
      state: incidents
        .filter((one) => within(one) > 0)
        .reduce<LinkState>((s, one) => worst(s, one.state), "ok"),
      up: Math.round((1 - downFor / Math.max(1, to - from)) * 10_000) / 100,
    });
  }
  return days;
}
