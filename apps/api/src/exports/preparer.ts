/**
 * يجهّز الملفات الطويلة في الخلفية، واحداً بعد واحد.
 * القائمة في القاعدة، فأي سيرفر يأخذ التالي، ومن توقف أثناء التجهيز يعود ملفه إلى الدور.
 */
import { EXPORT_LIMITS } from "@dahab/shared";
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { exportFiles } from "../db/schema/index.ts";
import { safeError } from "../http/logging.ts";
import { loadActor } from "../lib/accounts.ts";
import type { Actor } from "../lib/actor.ts";
import { AppError } from "../lib/errors.ts";
import type { FileStore } from "../lib/file-store.ts";
import { type Content, countRows, describe, documentOf, FORMATS, fits } from "./definition.ts";
import { type Exporter, tooLong } from "./exporter.ts";
import { judge, lockUser } from "./limits.ts";
import { stampOf } from "./records.ts";
import type { Renderer } from "./renderer.ts";

type FileRow = typeof exportFiles.$inferSelect;

const EVERY = 2000;
/** أطول من أكبر ملف بكثير */
const LEASE_MINUTES = 15;
const MAX_ATTEMPTS = 2;
const HOUR = 3_600_000;

export class Preparer {
  readonly #db: Db;
  readonly #exporter: Exporter;
  readonly #renderer: Renderer;
  readonly #store: FileStore;
  #running: Promise<void> | null = null;
  #timer: NodeJS.Timeout | undefined;

  constructor(db: Db, exporter: Exporter, renderer: Renderer, store: FileStore) {
    this.#db = db;
    this.#exporter = exporter;
    this.#renderer = renderer;
    this.#store = store;
  }

  start(onError: (error: unknown) => void): void {
    this.#timer = setInterval(() => {
      this.#running ??= this.prepareAll()
        .catch(onError)
        .finally(() => {
          this.#running = null;
        });
    }, EVERY).unref();
  }

  /** ينتظر الملف الذي بدأ، فلا يعاد من أوله */
  async stop(): Promise<void> {
    clearInterval(this.#timer);
    await this.#running;
  }

  async prepareAll(): Promise<void> {
    for (let row = await this.#next(); row; row = await this.#next()) await this.#prepare(row);
  }

  #next(): Promise<FileRow | undefined> {
    return this.#db.asSystem(async (tx) => {
      const [next] = await tx
        .select({ id: exportFiles.id })
        .from(exportFiles)
        .where(
          and(
            eq(exportFiles.state, "preparing"),
            or(
              isNull(exportFiles.startedAt),
              lt(exportFiles.startedAt, sql`now() - make_interval(mins => ${LEASE_MINUTES})`),
            ),
          ),
        )
        .orderBy(asc(exportFiles.id))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!next) return undefined;
      const [row] = await tx
        .update(exportFiles)
        .set({ startedAt: new Date(), attempts: sql`${exportFiles.attempts} + 1` })
        .where(eq(exportFiles.id, next.id))
        .returning();
      return row;
    });
  }

  async #prepare(row: FileRow): Promise<void> {
    try {
      // السيرفر توقف مرتين أثناءه، فلا يوقفه مرة ثالثة
      if (row.attempts > MAX_ATTEMPTS) throw new AppError(500, "export_failed", UNKNOWN);
      const actor = await this.#db.asSystem((tx) => loadActor(tx, row.userId, row.coverId));
      if (!actor || !isStillHis(row, actor)) throw new AppError(403, "moved", MOVED);
      const definition = this.#exporter.definitionOf(row.name);
      const reader = row.hasPhones ? { ...actor, seesPhones: true as const } : actor;
      const { maxRows, label } = FORMATS[row.format];
      const at = new Date();
      const query = row.query;
      const content = await definition.read(reader, query, maxRows);
      if (!fits(content, maxRows)) throw tooLong(label, maxRows);
      if (!(await this.#reserve(row, actor, content))) return;
      const { document, fileName } = await this.#db.asActor(actor, async (tx) => {
        const stamp = await stampOf(tx, definition, query, content);
        const description = await describe(tx, definition, actor, query);
        return documentOf(content, description, { fullName: actor.fullName, at, stamp });
      });
      const { bytes, extension } = await this.#renderer.render(document, row.format);
      await this.#finish(row, bytes, `${fileName}.${extension}`);
    } catch (error) {
      if (!(error instanceof AppError)) console.error("export failed", row.id, safeError(error));
      const answer = error instanceof AppError ? error.message : UNKNOWN;
      await this.#save(row, { state: "failed", answer });
    }
  }

  /** الآن عُرف عدد الأسطر. ما وافق عليه مديره لا يُفحص مرة ثانية */
  #reserve(row: FileRow, actor: Actor, content: Content): Promise<boolean> {
    return this.#db.asSystem(async (tx) => {
      const rows = countRows(content);
      await lockUser(tx, row.userId);
      const verdict = row.decidedAt
        ? { allowed: true, isNotable: true }
        : await judge(tx, actor, { ...row, rows }, row.id);
      await tx
        .update(exportFiles)
        .set({
          rows,
          isNotable: verdict.isNotable,
          ...(verdict.allowed ? {} : { state: "over_limit", startedAt: null, attempts: 0 }),
        })
        .where(eq(exportFiles.id, row.id));
      return verdict.allowed;
    });
  }

  async #finish(row: FileRow, bytes: Buffer, fileName: string): Promise<void> {
    const storedAs = await this.#store.save(bytes);
    const hours = row.decidedAt ? EXPORT_LIMITS.approvalHours : EXPORT_LIMITS.keepDays * 24;
    const expiresAt = new Date(Date.now() + hours * HOUR);
    await this.#save(row, { state: "ready", storedAs, fileName, expiresAt });
  }

  #save(row: FileRow, values: Partial<typeof exportFiles.$inferInsert>) {
    return this.#db.asSystem((tx) =>
      tx.update(exportFiles).set(values).where(eq(exportFiles.id, row.id)),
    );
  }
}

const UNKNOWN = "حدث خطأ أثناء التجهيز. اطلبه مرة ثانية";
const MOVED = "تغيّر حسابك بعد طلبه. اطلبه من جديد";

/** من أُوقف أو نُقل أو انتهت تغطيته لا يصله ملف من مكانه السابق */
export const isStillHis = (
  file: Pick<FileRow, "userId" | "branchId" | "regionId" | "coverId">,
  actor: Actor,
): boolean =>
  file.userId === actor.id &&
  file.branchId === actor.branchId &&
  file.regionId === actor.regionId &&
  file.coverId === (actor.coverId ?? null);
