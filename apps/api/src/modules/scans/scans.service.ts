/** محطة المسح: كل مسحة تُحفظ مقبولة أو مرفوضة، والشحنة تتغير معها في المعاملة نفسها */
import {
  type closeSessionBody,
  isoDayOf,
  type MissingItem,
  type Scan,
  type ScanResult,
  type ScanSession,
  type ScanSessionRow,
  type scanBody,
  type scanSessionBody,
  type scanSessionListQuery,
} from "@dahab/shared";
import { and, desc, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { bags, scanSessions, scans, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { branchNameOf, inBranches } from "../../lib/scope.ts";
import { CourierDaysService } from "../courier-days/courier-days.service.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { type Accepted, effectOf } from "./scan-effects.ts";
import {
  assertMayScan,
  assertWorksAt,
  countersOf,
  lockSession,
  lockWaiting,
  type SessionRow,
  subjectOf,
  waitingItems,
} from "./session.ts";

/** آخر ما يظهر على شاشة المسح، وما يُعرض من الناقص */
const LAST_SCANS = 50;
const WAITING_SHOWN = 200;

type ScanRow = typeof scans.$inferSelect;
const toScan = (row: ScanRow): Scan => ({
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

/** أرقام عربية ومسافات تأتي مع الكتابة باليد أو من بعض الماسحات */
const normalizeCode = (code: string): string =>
  code
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/\s/g, "")
    .toUpperCase();

export class ScansService {
  readonly #db: Db;
  readonly #operations: OperationsService;
  readonly #days: CourierDaysService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
    this.#days = new CourierDaysService(db, operations);
  }

  list(
    actor: Actor,
    query: z.output<typeof scanSessionListQuery>,
    size = PAGE,
  ): Promise<{ items: ScanSessionRow[]; nextCursor: number | null }> {
    return this.#db.asActor(actor, async (tx) => {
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
    });
  }

  /** يفتح عملاً جديداً، أو يكمل المفتوح نفسه إذا بدأه غيره */
  open(actor: Actor, input: z.output<typeof scanSessionBody>): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      assertMayScan(actor, input.kind);
      await assertWorksAt(tx, actor, input.branchId);
      const values = {
        ...(await subjectOf(tx, input)),
        kind: input.kind,
        branchId: input.branchId,
        stationId: actor.stationId,
        openedBy: actor.id,
        openedByName: actor.fullName,
      };
      const [created] = await tx
        .insert(scanSessions)
        .values(values)
        .onConflictDoNothing()
        .returning({ id: scanSessions.id });
      if (created) return created;
      const running = await runningLike(tx, values);
      if (!isStale(running)) return { id: running.id };
      await tx
        .update(scanSessions)
        .set({ closedAt: new Date(), closedBy: actor.id })
        .where(eq(scanSessions.id, running.id));
      return onlyRow(
        await tx.insert(scanSessions).values(values).returning({ id: scanSessions.id }),
      );
    });
  }

  get(actor: Actor, id: number, last = LAST_SCANS): Promise<ScanSession> {
    return this.#db.asActor(actor, async (tx) => {
      const session = await readSession(tx, actor, id);
      const [row] = await tx.select(LISTED).from(scanSessions).where(eq(scanSessions.id, id));
      if (!row) throw notFound("عمل المسح");
      const done = await tx
        .select()
        .from(scans)
        .where(eq(scans.sessionId, id))
        .orderBy(desc(scans.id))
        .limit(last);
      const { scanned, refused, ...shown } = withTimes(row);
      return { ...shown, counters: await countersOf(tx, session), scans: done.map(toScan) };
    });
  }

  waiting(actor: Actor, id: number, limit = WAITING_SHOWN): Promise<MissingItem[]> {
    return this.#db.asActor(actor, async (tx) => {
      const session = await readSession(tx, actor, id);
      return session.closedAt ? [] : waitingItems(tx, session, limit);
    });
  }

  scan(actor: Actor, id: number, input: z.output<typeof scanBody>): Promise<ScanResult> {
    return this.#db.asActor(actor, async (tx) => {
      const session = await lockSession(tx, actor, id);
      const [before] = await tx.select().from(scans).where(eq(scans.requestId, input.requestId));
      if (before) {
        if (before.sessionId !== id) {
          throw new AppError(409, "request_reused", "رقم الطلب مستعمل لمسحة أخرى");
        }
        return { scan: toScan(before), counters: await countersOf(tx, session) };
      }
      const code = normalizeCode(input.code);
      const result = await this.#try(tx, actor, session, code, Boolean(input.typedReason));
      const saved = onlyRow(
        await tx
          .insert(scans)
          .values({
            ...result,
            sessionId: id,
            requestId: input.requestId,
            typedReason: input.typedReason ?? null,
            actorId: actor.id,
          })
          .returning(),
      );
      const after = onlyRow(
        await tx
          .update(scanSessions)
          .set({
            scanned: session.scanned + saved.count,
            refused: session.refused + (saved.refusal ? 1 : 0),
          })
          .where(eq(scanSessions.id, id))
          .returning(),
      );
      return { scan: toScan(saved), counters: await countersOf(tx, after) };
    });
  }

  /** المعاملة الداخلية تلغي أثر المسحة المرفوضة وحدها، وتبقى المسحة نفسها مسجلة */
  async #try(
    tx: Tx,
    actor: Actor,
    session: SessionRow,
    code: string,
    isTyped: boolean,
  ): Promise<Accepted & { refusal: string | null }> {
    try {
      const accepted = await tx.transaction((inner) =>
        effectOf(
          { tx: inner, actor, session, operations: this.#operations, days: this.#days },
          code,
          isTyped,
        ),
      );
      return { ...accepted, refusal: null };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      const [known] = await tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(eq(shipments.number, code));
      return {
        code,
        shipmentId: known?.id ?? null,
        bagId: null,
        count: 0,
        message: error.message,
        place: null,
        refusal: error.code,
      };
    }
  }

  /** الإنهاء يغلق الكيس، والجرد لا ينتهي وفيه ما لم يُمسح إلا ببلاغ عنه */
  close(actor: Actor, id: number, input: z.output<typeof closeSessionBody>) {
    return this.#db.asActor(actor, async (tx) => {
      const session = await lockSession(tx, actor, id);
      const missing = session.kind === "stocktake" ? await lockWaiting(tx, session) : [];
      if (missing.length > 0) {
        if (!input.reportMissing) {
          throw new AppError(409, "stocktake_incomplete", `بقيت ${missing.length} لم تُمسح`);
        }
        const { note } = input;
        if (!note) throw invalidField("note", "اكتب ما تعرفه عن الناقص");
        for (const row of missing) {
          await this.#operations.apply(tx, actor, row, { operation: "report_missing", note });
        }
      }
      if (session.kind === "bag" && session.bagId !== null) await sealBag(tx, session.bagId);
      await tx
        .update(scanSessions)
        .set({ closedAt: new Date(), closedBy: actor.id, note: input.note })
        .where(eq(scanSessions.id, id));
      return { missing: missing.length };
    });
  }
}

async function readSession(tx: Tx, actor: Actor, id: number): Promise<SessionRow> {
  const [session] = await tx
    .select()
    .from(scanSessions)
    .where(and(eq(scanSessions.id, id), inBranches(actor, scanSessions.branchId)));
  if (!session) throw notFound("عمل المسح");
  return session;
}

type Opening = Pick<
  SessionRow,
  "kind" | "branchId" | "courierId" | "tripId" | "bagId" | "merchantId"
>;
async function runningLike(tx: Tx, like: Opening): Promise<SessionRow> {
  return onlyRow(
    await tx
      .select()
      .from(scanSessions)
      .where(
        and(
          eq(scanSessions.kind, like.kind),
          eq(scanSessions.branchId, like.branchId),
          sql`${scanSessions.courierId} is not distinct from ${like.courierId}`,
          sql`${scanSessions.tripId} is not distinct from ${like.tripId}`,
          sql`${scanSessions.bagId} is not distinct from ${like.bagId}`,
          sql`${scanSessions.merchantId} is not distinct from ${like.merchantId}`,
          isNull(scanSessions.closedAt),
        ),
      )
      .for("update"),
  );
}

/** عمل أمس لا يختلط بعمل اليوم. الرحلة والكيس والجرد قد تمتد إلى يوم آخر */
const isStale = ({ kind, openedAt }: SessionRow): boolean =>
  !["load", "arrive", "bag", "unbag", "stocktake"].includes(kind) &&
  isoDayOf(openedAt) !== isoDayOf(new Date());

async function sealBag(tx: Tx, bagId: number): Promise<void> {
  if ((await tx.$count(shipments, eq(shipments.bagId, bagId))) === 0) {
    throw new AppError(409, "bag_empty", "الكيس فارغ");
  }
  await tx
    .update(bags)
    .set({ status: "sealed" })
    .where(and(eq(bags.id, bagId), eq(bags.status, "open")));
}
