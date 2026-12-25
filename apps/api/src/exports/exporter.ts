/**
 * تنزيل Excel وPDF من أي مكان في النظام.
 * القسم يعطي استعلام شاشته نفسه وأعمدتها، والباقي هنا: الصلاحية والحد والسجل ورسم الملف.
 */
import { Worker } from "node:worker_threads";
import { formatDateTime, formatNumber, isoDayOf, type Permission } from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { actorOf, allow, metaOf } from "../http/guards.ts";
import type { App } from "../http/module.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError } from "../lib/errors.ts";
import type { ExportDocument, Sheet } from "./document.ts";
import { describeFilters, type Filter } from "./filters.ts";

const FORMATS = {
  xlsx: {
    label: "Excel",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    maxRows: 20_000,
    advice: "ضيّق الفلاتر ثم نزّلها",
  },
  pdf: {
    label: "PDF",
    mime: "application/pdf",
    maxRows: 2000,
    advice: "نزّلها Excel أو ضيّق الفلاتر",
  },
} as const;
export type ExportFormat = keyof typeof FORMATS;
const formatQuery = z.object({ format: z.enum(["xlsx", "pdf"], "اختر Excel أو PDF") });

/** ملفات تنتظر دورها في السيرفر الواحد. بعدها نطلب من المستخدم أن يعيد المحاولة */
const MAX_WAITING = 20;

interface Definition<Query extends z.ZodType> {
  /** آخر المسار: ‎/api/exports/<name> */
  name: string;
  permissions: [Permission, ...Permission[]];
  query: Query;
  filters?: (query: z.output<Query>) => Filter[];
  /** يقرأ بخدمة الشاشة نفسها، فلا يصل الملف إلى ما لا تصل إليه. maxRows حجم الدفعة المطلوبة */
  read: (
    actor: Actor,
    query: z.output<Query>,
    maxRows: number,
  ) => Promise<{ title: string; sheets: Sheet[]; complete?: boolean }>;
}

export class Exporter {
  readonly #db: Db;
  #waiting = 0;
  #last: Promise<unknown> = Promise.resolve();

  constructor(db: Db) {
    this.#db = db;
  }

  route<Query extends z.ZodType>(app: App, definition: Definition<Query>): void {
    app.get(
      `/api/exports/${definition.name}`,
      {
        onRequest: allow(...definition.permissions),
        schema: { querystring: z.intersection(formatQuery, definition.query) },
      },
      async (request, reply) => {
        const { format, ...query } = request.query as z.output<typeof formatQuery>;
        const { name, file } = await this.#build(
          definition,
          actorOf(request),
          query as z.output<Query>,
          format,
          metaOf(request),
        );
        return reply
          .header("Content-Type", FORMATS[format].mime)
          .header("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
          .header("Cache-Control", "no-store")
          .send(file);
      },
    );
  }

  async #build<Query extends z.ZodType>(
    { name, filters, read }: Definition<Query>,
    actor: Actor,
    query: z.output<Query>,
    format: ExportFormat,
    meta: RequestMeta,
  ) {
    const { label, maxRows, advice } = FORMATS[format];
    const at = new Date();
    const { title, sheets, complete = true } = await read(actor, query, maxRows);
    const rows = sheets.reduce((sum, { rows }) => sum + rows.length, 0);
    if (!complete || rows > maxRows) {
      throw new AppError(
        422,
        "too_many_rows",
        `ملف ${label} يتسع لـ ${formatNumber(maxRows)} سطر، وهذه القائمة أطول. ${advice}`,
      );
    }
    const { about, place } = await this.#db.asActor(actor, async (tx) => {
      const chosen = await describeFilters(tx, filters?.(query) ?? []);
      const [scope] = await describeFilters(tx, [
        ["النطاق", actor.branchId === null ? undefined : { of: "branch", id: actor.branchId }],
        ["النطاق", actor.regionId === null ? undefined : { of: "region", id: actor.regionId }],
      ]);
      await writeAudit(tx, meta, {
        actor,
        action: "export.downloaded",
        entity: { id: name, label: title },
        regionId: actor.regionId,
        branchId: actor.branchId,
        after: {
          format: label,
          rows,
          filters: chosen.map(([label, value]) => `${label}: ${value}`).join("، ") || "بلا فلاتر",
        },
      });
      return { about: scope ? [scope, ...chosen] : chosen, place: scope?.[1] };
    });
    const document: ExportDocument = {
      title,
      about: [
        ...about,
        ["نزّله", actor.fullName],
        ["وقت البيانات", formatDateTime(at.toISOString())],
      ],
      sheets,
    };
    const parts = [title, place, isoDayOf(at)].filter((part) => part !== undefined);
    return {
      name: `${parts.join("-").replace(/[\s/\\]+/g, "-")}.${format}`,
      file: await this.#inTurn(() => render(document, format)),
    };
  }

  /** ملف واحد في كل مرة، فلا تأخذ التنزيلات معالجات السيرفر من العمل اليومي */
  async #inTurn<T>(run: () => Promise<T>): Promise<T> {
    if (this.#waiting >= MAX_WAITING) {
      throw new AppError(503, "exports_busy", "تنزيلات كثيرة الآن. حاول بعد دقيقة");
    }
    this.#waiting += 1;
    const turn = this.#last.then(run);
    this.#last = turn.catch(() => undefined);
    try {
      return await turn;
    } finally {
      this.#waiting -= 1;
    }
  }
}

function render(document: ExportDocument, format: ExportFormat): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./render.worker.ts", import.meta.url), {
      workerData: { document, format },
    });
    worker.once("message", (file: Uint8Array) => resolve(Buffer.from(file)));
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`export worker stopped with code ${code}`)));
  });
}
