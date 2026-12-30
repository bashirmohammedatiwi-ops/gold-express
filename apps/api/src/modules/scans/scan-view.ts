/** أعمال المسح وآخر مسحاتها كما تظهر على الشاشة */
import type { Scan, ScanSession, ScanSessionRow, scanSessionListQuery } from "@dahab/shared";
import { and, desc, eq, isNotNull, isNull, lt } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { scanSessions, scans } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { asideOf, countersOf, type SessionRow } from "./session.ts";

type ScanRow = typeof scans.$inferSelect;
export const toScan = (row: ScanRow): Scan => ({
  id: row.id,
  code: row.code,
  count: row.count,
  ok: row.refusal === null,
  reason: row.refusal,
  message: row.message,
  place: row.place,
  at: row.at.toISOString(),
});

const LISTED = {
  id: scanSessions.id,
  kind: scanSessions.kind,
  branchId: scanSessions.branchId,
  branchName: branchNameOf(scanSessions.branchId),
  subject: scanSessions.subject,
  openedByName: scanSessions.openedByName,
  openedAt: scanSessions.openedAt,
  closedAt: scanSessions.closedAt,
  scanned: scanSessions.scanned,
  refused: scanSessions.refused,
};
const withTimes = <T extends { openedAt: Date; closedAt: Date | null }>(row: T) => ({
  ...row,
  openedAt: row.openedAt.toISOString(),
  closedAt: row.closedAt?.toISOString() ?? null,
});

type Query = z.output<typeof scanSessionListQuery>;

export async function listSessions(
  tx: Tx,
  actor: Actor,
  query: Query,
  size: number,
): Promise<{ items: ScanSessionRow[]; nextCursor: number | null }> {
  const { branchId, kind, open, cursor } = query;
  const rows = await tx
    .select(LISTED)
    .from(scanSessions)
    .where(
      and(
        inBranches(actor, scanSessions.branchId),
        branchId ? eq(scanSessions.branchId, branchId) : undefined,
        kind ? eq(scanSessions.kind, kind) : undefined,
        open === undefined
          ? undefined
          : open
            ? isNull(scanSessions.closedAt)
            : isNotNull(scanSessions.closedAt),
        cursor ? lt(scanSessions.id, cursor) : undefined,
      ),
    )
    .orderBy(desc(scanSessions.id))
    .limit(size + 1);
  const page = pageOf(rows, (row) => row.id, size);
  return { ...page, items: page.items.map(withTimes) };
}

export async function viewSession(
  tx: Tx,
  actor: Actor,
  id: number,
  last: number,
): Promise<ScanSession> {
  const [found] = await tx
    .select({ session: scanSessions, branchName: LISTED.branchName })
    .from(scanSessions)
    .where(and(eq(scanSessions.id, id), inBranches(actor, scanSessions.branchId)));
  if (!found) throw notFound("عمل المسح");
  const { session, branchName } = found;
  const done = await tx
    .select()
    .from(scans)
    .where(eq(scans.sessionId, id))
    .orderBy(desc(scans.id))
    .limit(last);
  const { kind, branchId, subject, openedByName, openedAt, closedAt, tripId } = session;
  const shown = withTimes({
    id,
    kind,
    branchId,
    branchName,
    subject,
    openedByName,
    openedAt,
    closedAt,
    tripId,
  });
  const counters = await countersOf(tx, session);
  return {
    ...shown,
    counters,
    aside: counters.extra ? await asideOf(tx, session, last) : [],
    scans: done.map(toScan),
  };
}

export async function readSession(tx: Tx, actor: Actor, id: number): Promise<SessionRow> {
  const [session] = await tx
    .select()
    .from(scanSessions)
    .where(and(eq(scanSessions.id, id), inBranches(actor, scanSessions.branchId)));
  if (!session) throw notFound("عمل المسح");
  return session;
}
