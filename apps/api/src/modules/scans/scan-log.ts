/** مسحات الفرع كلها، من أي عمل كانت: قائمتها لحظة بلحظة، ولماذا رُفض ما رُفض */
import {
  MIN_SCAN_REFUSALS,
  normalizeCode,
  outcomeOf,
  REFUSAL_PAGE_SIZE,
  SCAN_DAYS,
  SCAN_OUTCOMES,
  SCAN_QUESTIONS,
  type ScanOutcome,
  type ScanRefusals,
  type ScanRow,
  type scanListQuery,
  type scanRefusalsQuery,
} from "@dahab/shared";
import {
  and,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  notInArray,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { z } from "zod";
import { elevated, type Tx } from "../../db/client.ts";
import { branches, scanSessions, scans, shipments, users } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { pageOf } from "../../lib/page.ts";
import { branchesInScope } from "../../lib/scope.ts";
import { endOf, startOf } from "../../lib/today.ts";
import { onDays } from "../shipments/shipment-filters.ts";
import { toScan } from "./scan-view.ts";

type Period = z.output<typeof scanRefusalsQuery>;
const DAY_MS = 86_400_000;

const OUTCOMES: Record<ScanOutcome, SQL | undefined> = {
  accepted: isNull(scans.refusal),
  repeated: eq(scans.refusal, "already_scanned"),
  asked: inArray(scans.refusal, [...SCAN_QUESTIONS]),
  refused: notInArray(scans.refusal, ["already_scanned", ...SCAN_QUESTIONS]),
};

async function assertReadable(tx: Tx, actor: Actor, { branchId, from, to }: Period) {
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
  if (days < 0) throw invalidField("to", "آخر يوم قبل أول يوم");
  if (days >= SCAN_DAYS) throw invalidField("from", `${SCAN_DAYS} يوماً كحد أقصى`);
  const [branch] = await tx
    .select({ id: branches.id })
    .from(branches)
    .where(and(eq(branches.id, branchId), branchesInScope(actor)));
  if (!branch) throw notFound("الفرع");
}

/**
 * أعمال الفرع التي كانت مفتوحة في هذه الأيام. المسحة لا تحمل فرعها، فنصل إليها من عملها بفهرسه،
 * ولا نمر على مسحات الشركة كلها.
 */
async function workDuring(tx: Tx, { branchId, from, to }: Period, sessionId?: number) {
  const work = await tx
    .select({ id: scanSessions.id })
    .from(scanSessions)
    .where(
      and(
        eq(scanSessions.branchId, branchId),
        sessionId ? eq(scanSessions.id, sessionId) : undefined,
        lt(scanSessions.openedAt, endOf(to)),
        or(isNull(scanSessions.closedAt), gte(scanSessions.closedAt, startOf(from))),
      ),
    );
  return work.length ? sql`${sql.param(work.map(({ id }) => id))}::integer[]` : null;
}
const during = ({ from, to }: Period) => and(...onDays(scans.at, from, to));

/** الأحدث أولاً */
export async function listScans(
  tx: Tx,
  actor: Actor,
  query: z.output<typeof scanListQuery>,
  size: number,
): Promise<{ items: ScanRow[]; nextCursor: number | null }> {
  await assertReadable(tx, actor, query);
  const { outcome, reason, sessionId, after, cursor } = query;
  const wanted = and(
    during(query),
    outcome && OUTCOMES[outcome],
    query.code ? eq(scans.code, normalizeCode(query.code)) : undefined,
    reason ? eq(scans.refusal, reason) : undefined,
    after === undefined ? undefined : gt(scans.id, after),
    cursor ? lt(scans.id, cursor) : undefined,
  );
  const work = await workDuring(tx, query, sessionId);
  if (!work) return { items: [], nextCursor: null };
  // آخر مسحات كل عمل من فهرسه، ثم الأحدث منها كلها. الأعمال قرأها بصلاحيته، فلا يُفحص عمل كل مسحة ثانية
  const latest = await elevated(tx, () =>
    tx.execute<{ id: string }>(sql`select recent.id
      from unnest(${work}) as work(id) cross join lateral (
        select ${scans.id} from ${scans} where ${scans.sessionId} = work.id and ${wanted}
        order by ${scans.id} desc limit ${size + 1}) recent
      order by recent.id desc limit ${size + 1}`),
  );
  if (!latest.rows.length) return { items: [], nextCursor: null };
  // قد يتجاوز ملف Excel عدد معاملات PostgreSQL. نمرّر المعرّفات دفعةً واحدة دون تحويلها إلى أعداد JS.
  const ids = latest.rows.map(({ id }) => id);
  const rows = await tx
    .select({
      scan: scans,
      kind: scanSessions.kind,
      subject: scanSessions.subject,
      actorName: users.fullName,
      shipmentNumber: shipments.number,
    })
    .from(scans)
    .innerJoin(scanSessions, eq(scanSessions.id, scans.sessionId))
    .leftJoin(users, eq(users.id, scans.actorId))
    .leftJoin(shipments, eq(shipments.id, scans.shipmentId))
    .where(sql`${scans.id} = any(${sql.param(ids)}::bigint[])`)
    .orderBy(desc(scans.id));
  const page = pageOf(rows, ({ scan }) => scan.id, size);
  return {
    ...page,
    items: page.items.map(({ scan, ...row }) => ({
      ...toScan(scan),
      ...{ sessionId: scan.sessionId, typedReason: scan.typedReason },
      ...row,
    })),
  };
}

export async function countRefusals(
  tx: Tx,
  actor: Actor,
  query: Period,
  size = REFUSAL_PAGE_SIZE,
): Promise<ScanRefusals> {
  await assertReadable(tx, actor, query);
  const work = await workDuring(tx, query);
  if (!work)
    return {
      outcomes: { accepted: 0, refused: 0, asked: 0, repeated: 0 },
      recurring: [],
      hasMoreCodes: false,
      reasons: [],
    };
  // عملاً عملاً من فهرسه وحده: فيه السبب والوقت، فلا تُقرأ المسحات نفسها
  const { rows } = await elevated(tx, () =>
    tx.execute<{ reason: string | null; count: number }>(sql`select reason, sum(count)::int as count
      from unnest(${work}) as work(id) cross join lateral (
        select ${scans.refusal} as reason, count(*) as count from ${scans}
        where ${scans.sessionId} = work.id and ${during(query)} group by 1) of_work
      group by reason`),
  );
  const outcomes = Object.fromEntries(
    SCAN_OUTCOMES.map((outcome) => [
      outcome,
      rows
        .filter(({ reason }) => outcomeOf(reason) === outcome)
        .reduce((sum, { count }) => sum + count, 0),
    ]),
  ) as ScanRefusals["outcomes"];
  // نقرأ الرموز بصلاحية الموظف نفسه، وفقط إن بلغ مجموع الرفض عتبة التكرار.
  const latest = sql`max(${scans.at})`.mapWith(scans.at);
  const codes =
    outcomes.refused < MIN_SCAN_REFUSALS
      ? []
      : await tx
          .select({ code: scans.code, count: count(), lastAt: latest })
          .from(scans)
          .where(and(sql`${scans.sessionId} = any(${work})`, during(query), OUTCOMES.refused))
          .groupBy(scans.code)
          .having(gte(count(), MIN_SCAN_REFUSALS))
          .orderBy(desc(count()), desc(latest), scans.code)
          .limit(size + 1)
          .offset(((query.codePage ?? 1) - 1) * REFUSAL_PAGE_SIZE);
  return {
    outcomes,
    recurring: codes.slice(0, size).map(({ code, count, lastAt }) => ({
      code,
      count,
      lastAt: lastAt.toISOString(),
    })),
    hasMoreCodes: codes.length > size,
    reasons: rows
      .flatMap(({ reason, count }) =>
        reason !== null && outcomeOf(reason) === "refused" ? [{ reason, count }] : [],
      )
      .sort((a, b) => b.count - a.count),
  };
}
