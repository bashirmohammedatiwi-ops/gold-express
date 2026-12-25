/**
 * تنزيل Excel وPDF من أي مكان في النظام.
 * القسم يعطي استعلام شاشته نفسه وأعمدتها، والباقي هنا: الصلاحية والحد والسجل ورسم الملف.
 * القصير يخرج في الجواب نفسه، والطويل يُجهَّز في الخلفية ويظهر في «ملفاتي».
 */
import { can, EXPORT_FORMATS, exportQueuedSchema, formatNumber, optionalText } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { exportFiles } from "../db/schema/index.ts";
import { actorOf, allow, metaOf, ready } from "../http/guards.ts";
import type { App } from "../http/module.ts";
import type { Actor, RequestMeta } from "../lib/actor.ts";
import { AppError, forbidden, invalidField } from "../lib/errors.ts";
import { type Definition, type ExportFormat, FORMATS, fits } from "./definition.ts";
import { recordDirect, recordLong } from "./records.ts";
import type { Renderer } from "./renderer.ts";

const optionsQuery = z.object({
  format: z.enum(EXPORT_FORMATS, "اختر Excel أو PDF"),
  /** لماذا يحتاج الهواتف كاملة. وجوده هو الطلب */
  phonesFor: optionalText(200).optional(),
});

export interface ExportRequest<Query extends z.ZodType = z.ZodType> {
  definition: Definition<Query>;
  query: z.output<Query>;
  format: ExportFormat;
  /** سبب طلب الهواتف كاملة. null إذا كانت مخفية */
  phonesFor: string | null;
}

export class Exporter {
  readonly #db: Db;
  readonly #renderer: Renderer;
  readonly #definitions = new Map<string, Definition<z.ZodType>>();

  constructor(db: Db, renderer: Renderer) {
    this.#db = db;
    this.#renderer = renderer;
  }

  route<Query extends z.ZodType>(app: App, definition: Definition<Query>): void {
    this.#definitions.set(definition.name, definition as unknown as Definition<z.ZodType>);
    app.get(
      `/api/exports/${definition.name}`,
      {
        onRequest: definition.permissions === "own" ? ready : allow(...definition.permissions),
        schema: { querystring: z.intersection(optionsQuery, definition.query) },
      },
      async (request, reply) => {
        const { format, phonesFor, ...query } = request.query as z.output<typeof optionsQuery>;
        const actor = actorOf(request);
        const wanted: ExportRequest<Query> = {
          definition,
          query: query as z.output<Query>,
          format,
          phonesFor: phonesFor ?? null,
        };
        if (phonesFor !== undefined) assertPhones(actor, wanted);
        const result = await this.#download(actor, wanted, metaOf(request));
        if (!("bytes" in result)) return reply.status(202).send(exportQueuedSchema.parse(result));
        return sendFile(reply, result);
      },
    );
  }

  /** لمن يعيد تجهيز ملف محفوظ أو يفتحه */
  definitionOf(name: string): Definition<z.ZodType> {
    const definition = this.#definitions.get(name);
    if (!definition) throw new Error(`no export named ${name}`);
    return definition;
  }

  async #download<Query extends z.ZodType>(
    actor: Actor,
    wanted: ExportRequest<Query>,
    meta: RequestMeta,
  ) {
    const { definition, query, format, phonesFor } = wanted;
    const { directRows, maxRows, label } = FORMATS[format];
    const at = new Date();
    const reader = phonesFor === null ? actor : { ...actor, seesPhones: true as const };
    const content = await definition.read(reader, query, directRows);
    if (!fits(content, directRows)) {
      if (maxRows === directRows) throw tooLong(label, maxRows);
      return recordLong(this.#db, actor, wanted, content.title);
    }
    const recorded = await recordDirect(this.#db, actor, wanted, content, at, meta);
    if (!("document" in recorded)) return recorded;
    try {
      const { bytes, extension } = await this.#renderer.render(recorded.document, format);
      return { bytes, fileName: `${recorded.fileName}.${extension}` };
    } catch (error) {
      // الملف لم يصل صاحبه، فلا يُحسب عليه
      await this.#db.asSystem((tx) =>
        tx.update(exportFiles).set({ state: "failed" }).where(eq(exportFiles.id, recorded.id)),
      );
      throw error;
    }
  }
}

function assertPhones(actor: Actor, { definition, phonesFor }: ExportRequest): void {
  if (!definition.hasPhones || !can(actor, "exports.phones")) {
    throw forbidden("الهواتف الكاملة بصلاحية تعطيها الإدارة العامة");
  }
  if (phonesFor === null) throw invalidField("phonesFor", "اكتب لماذا تحتاجها كاملة");
}

export const tooLong = (label: string, maxRows: number) =>
  new AppError(
    422,
    "too_many_rows",
    `ملف ${label} يتسع لـ ${formatNumber(maxRows)} سطر، وهذه القائمة أطول. ${
      label === "PDF" ? "نزّلها Excel أو ضيّق الفلاتر" : "ضيّق الفلاتر ثم نزّلها"
    }`,
  );

const MIMES: Record<string, string> = {
  xlsx: FORMATS.xlsx.mime,
  pdf: FORMATS.pdf.mime,
  zip: "application/zip",
};
interface Reply {
  header(name: string, value: string): Reply;
  send(body: Buffer): unknown;
}
export const sendFile = <R extends Reply>(
  reply: R,
  { bytes, fileName }: { bytes: Buffer; fileName: string },
) =>
  reply
    .header("Content-Type", MIMES[fileName.split(".").at(-1) ?? ""] ?? "application/octet-stream")
    .header("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`)
    .header("Cache-Control", "no-store")
    .send(bytes);
