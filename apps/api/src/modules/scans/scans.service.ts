/** محطة المسح: كل مسحة تُحفظ مقبولة أو مرفوضة، والشحنة تتغير معها في المعاملة نفسها */
import {
  type closeSessionBody,
  isoDayOf,
  type MissingItem,
  normalizeCode,
  type OtherTrip,
  OUR_NUMBER,
  type ParcelChoice,
  type ScanResult,
  type ScanSession,
  type scanBody,
  type scanListQuery,
  type scanRefusalsQuery,
  type scanSessionBody,
  type scanSessionListQuery,
} from "@dahab/shared";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { bags, scanSessions, scans, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { PAGE } from "../../lib/page.ts";
import { CourierDaysService } from "../courier-days/courier-days.service.ts";
import { sendReturns } from "../handovers/handover-file.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import { type Accepted, effectOf, replayScan } from "./scan-effects.ts";
import { countRefusals, listScans } from "./scan-log.ts";
import { listSessions, readSession, toScan, viewSession } from "./scan-view.ts";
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

const reused = () => new AppError(409, "request_reused", "رقم الطلب مستعمل لمسحة أخرى");

/** المسحات قبل الترقية سجّلت رقم الشحنة النهائي فقط، ولو قُرئ وصل التاجر أو الملصق القديم. */
async function legacyMatch(tx: Tx, row: typeof scans.$inferSelect, code: string) {
  if (code === row.code || code === OUR_NUMBER + row.code) return true;
  if (row.shipmentId === null || row.refusal || code.startsWith(OUR_NUMBER)) return false;
  return (
    (await tx.$count(
      shipments,
      and(
        eq(shipments.id, row.shipmentId),
        or(
          eq(shipments.reference, code),
          eq(shipments.oldNumber, code),
          eq(shipments.carrierNumber, code),
        ),
      ),
    )) === 1
  );
}

/** آخر ما يظهر على شاشة المسح، وما يُعرض من الناقص */
const LAST_SCANS = 50;
const WAITING_SHOWN = 200;

type Tried = Accepted & {
  refusal: string | null;
  choices?: ParcelChoice[] | undefined;
  otherTrip?: OtherTrip | undefined;
};

export class ScansService {
  readonly #db: Db;
  readonly #operations: OperationsService;
  readonly #days: CourierDaysService;

  constructor(db: Db, operations: OperationsService) {
    this.#db = db;
    this.#operations = operations;
    this.#days = new CourierDaysService(db, operations);
  }

  list(actor: Actor, query: z.output<typeof scanSessionListQuery>, size = PAGE) {
    return this.#db.asActor(actor, (tx) => listSessions(tx, actor, query, size));
  }

  /** مسحات الفرع من كل أعماله */
  log(actor: Actor, query: z.output<typeof scanListQuery>, size = PAGE) {
    return this.#db.asActor(actor, (tx) => listScans(tx, actor, query, size));
  }

  refusals(actor: Actor, query: z.output<typeof scanRefusalsQuery>, size?: number) {
    return this.#db.asActor(actor, (tx) => countRefusals(tx, actor, query, size));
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
    return this.#db.asActor(actor, (tx) => viewSession(tx, actor, id, last));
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
      const code = normalizeCode(input.code);
      const [before] = await tx.select().from(scans).where(eq(scans.requestId, input.requestId));
      if (before) {
        if (
          before.sessionId !== id ||
          before.actorId !== actor.id ||
          before.typedReason !== (input.typedReason ?? null)
        )
          throw reused();
        if (before.requestCode === null) {
          if (!(await legacyMatch(tx, before, code))) throw reused();
        } else if (
          before.requestCode !== code ||
          before.confirmedTripId !== (input.otherTripId ?? null)
        ) {
          throw reused();
        }
        return {
          ...(await replayScan(tx, actor, session, code, toScan(before))),
          counters: await countersOf(tx, session),
        };
      }
      const { choices, otherTrip, ...result } = await this.#try(tx, actor, session, code, input);
      // إذا سبقتنا جلسة أخرى، يتراجع أثر المسحة مع المعاملة كلها.
      const [saved] = await tx
        .insert(scans)
        .values({
          ...result,
          sessionId: id,
          requestId: input.requestId,
          requestCode: code,
          confirmedTripId: input.otherTripId ?? null,
          typedReason: input.typedReason ?? null,
          actorId: actor.id,
        })
        .onConflictDoNothing({ target: scans.requestId })
        .returning();
      if (!saved) throw reused();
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
      return { scan: toScan(saved), counters: await countersOf(tx, after), choices, otherTrip };
    });
  }

  /** المعاملة الداخلية تلغي أثر المسحة المرفوضة وحدها، وتبقى المسحة نفسها مسجلة */
  async #try(
    tx: Tx,
    actor: Actor,
    session: SessionRow,
    code: string,
    { typedReason, otherTripId }: z.output<typeof scanBody>,
  ): Promise<Tried> {
    try {
      const accepted = await tx.transaction((inner) =>
        effectOf(
          {
            ...{ tx: inner, actor, session, otherTripId },
            ...{ operations: this.#operations, days: this.#days },
          },
          code,
          Boolean(typedReason),
        ),
      );
      return { ...accepted, refusal: null };
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      const plain = code.replace(OUR_NUMBER, "");
      const [known] = await tx
        .select({ id: shipments.id })
        .from(shipments)
        .where(or(eq(shipments.number, plain), eq(shipments.oldNumber, plain)))
        .limit(1);
      return {
        code: plain,
        shipmentId: error.choices ? null : (known?.id ?? null),
        bagId: null,
        count: 0,
        message: error.message,
        place: null,
        refusal: error.code,
        choices: error.choices,
        otherTrip: error.otherTrip,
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
      if (session.kind === "to_merchant" && session.merchantId !== null) {
        await sendReturns(tx, session.merchantId, session.branchId);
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
