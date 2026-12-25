/** تنزيل Excel وPDF من تطبيق التاجر، لمن له صلاحيته. كل ملف في سجل فريقه وباسم من نزّله */
import { EXPORT_FORMATS, type MemberPower, memberCan } from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../db/client.ts";
import { metaOf } from "../http/guards.ts";
import { allowMember, memberOf } from "../http/member-guard.ts";
import type { App } from "../http/module.ts";
import { writeAudit } from "../lib/audit.ts";
import { forbidden } from "../lib/errors.ts";
import type { Member } from "../lib/member.ts";
import { type Content, countRows, documentOf, FORMATS, fits } from "./definition.ts";
import { sendFile, tooLong } from "./exporter.ts";
import type { Renderer } from "./renderer.ts";

interface MemberFile {
  name: string;
  /** صلاحية الشاشة نفسها، فوق صلاحية التنزيل */
  power: MemberPower;
  read: (member: Member, maxRows: number) => Promise<Content>;
}

export class MemberExporter {
  readonly #db: Db;
  readonly #renderer: Renderer;

  constructor(db: Db, renderer: Renderer) {
    this.#db = db;
    this.#renderer = renderer;
  }

  route(app: App, { name, power, read }: MemberFile): void {
    app.get(
      `/api/exports/${name}`,
      {
        onRequest: allowMember("exports.download"),
        schema: { querystring: z.object({ format: z.enum(EXPORT_FORMATS, "اختر Excel أو PDF") }) },
      },
      async (request, reply) => {
        const member = memberOf(request);
        if (!memberCan(member, power)) throw forbidden("ليست لديك صلاحية");
        const { format } = request.query;
        const { directRows, label } = FORMATS[format];
        const content = await read(member, directRows);
        if (!fits(content, directRows)) throw tooLong(label, directRows);
        const { fullName, merchantName, merchantId, branchId } = member;
        const description = { about: [], filters: "", place: merchantName };
        const by = { fullName, at: new Date(), stamp: null };
        const { document, fileName } = documentOf(content, description, by);
        const { bytes, extension } = await this.#renderer.render(document, format);
        await this.#db.asMember(member, (tx) =>
          writeAudit(tx, metaOf(request), {
            ...{ actor: null, member, merchantId, branchId },
            action: "export.downloaded",
            entity: { id: name, label: content.title },
            after: { format: label, rows: countRows(content) },
          }),
        );
        return sendFile(reply, { bytes, fileName: `${fileName}.${extension}` });
      },
    );
  }
}
