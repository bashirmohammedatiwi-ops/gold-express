/** تنزيل Excel وPDF من بوابة شركات التوصيل، لمديرها. كل ملف في السجل باسم من نزّله */
import { EXPORT_FORMATS } from "@dahab/shared";
import { z } from "zod";
import { type Db, elevated } from "../db/client.ts";
import { allowCarrier, carrierUserOf } from "../http/carrier-guard.ts";
import { metaOf } from "../http/guards.ts";
import type { App } from "../http/module.ts";
import { writeAudit } from "../lib/audit.ts";
import type { CarrierUser } from "../lib/carrier-user.ts";
import { type Content, countRows, documentOf, FORMATS, fits } from "./definition.ts";
import { sendFile, tooLong } from "./exporter.ts";
import { assertWithinDay } from "./member-exporter.ts";
import type { Renderer } from "./renderer.ts";

interface CarrierExport<Q extends z.ZodObject> {
  name: string;
  /** فيه بيانات زبائن، فيدخل في حد اليوم للشركة كلها */
  hasCustomers?: true;
  query: Q;
  read: (user: CarrierUser, query: z.output<Q>, maxRows: number) => Promise<Content>;
}

const format = z.enum(EXPORT_FORMATS, "اختر Excel أو PDF");

export class CarrierExporter {
  readonly #db: Db;
  readonly #renderer: Renderer;

  constructor(db: Db, renderer: Renderer) {
    this.#db = db;
    this.#renderer = renderer;
  }

  route<Q extends z.ZodObject>(app: App, file: CarrierExport<Q>): void {
    const { name, hasCustomers = false } = file;
    app.get(
      `/api/exports/${name}`,
      {
        onRequest: allowCarrier("manager"),
        schema: { querystring: file.query.extend({ format }) },
      },
      async (request, reply) => {
        const user = carrierUserOf(request);
        const query = request.query as z.output<Q> & { format: z.output<typeof format> };
        const { directRows, label } = FORMATS[query.format];
        const content = await file.read(user, query, directRows);
        if (!fits(content, directRows)) throw tooLong(label, directRows);
        const { fullName, carrierName, carrierId } = user;
        const description = { about: [], filters: "", place: carrierName };
        const by = { fullName, at: new Date(), stamp: null };
        const { document, fileName } = documentOf(content, description, by);
        const { bytes, extension } = await this.#renderer.render(document, query.format);
        const rows = countRows(content);
        await this.#db.asCarrier(user, (tx) =>
          elevated(tx, async () => {
            if (hasCustomers) await assertWithinDay(tx, carrierId, name, rows);
            await writeAudit(tx, metaOf(request), {
              ...{ actor: null, carrierUser: user, merchantId: carrierId },
              action: "export.downloaded",
              entity: { id: name, label: content.title },
              after: { format: label, rows },
            });
          }),
        );
        return sendFile(reply, { bytes, fileName: `${fileName}.${extension}` });
      },
    );
  }
}
