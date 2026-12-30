/** تنزيل Excel وPDF من تطبيق التاجر، لمن له صلاحيته. كل ملف في سجل فريقه وباسم من نزّله */
import {
  EXPORT_FORMATS,
  EXPORT_LIMITS,
  inOrderWords,
  type MemberPower,
  memberCan,
  oursInOrderWords,
} from "@dahab/shared";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { type Db, onlyRow, type Tx } from "../db/client.ts";
import { auditLog } from "../db/schema/index.ts";
import { metaOf } from "../http/guards.ts";
import { allowMember, memberOf } from "../http/member-guard.ts";
import type { App } from "../http/module.ts";
import { writeAudit } from "../lib/audit.ts";
import { AppError, forbidden } from "../lib/errors.ts";
import type { Member } from "../lib/member.ts";
import { type Content, countRows, documentOf, FORMATS, fits } from "./definition.ts";
import { sendFile, tooLong } from "./exporter.ts";
import { startOfToday } from "./limits.ts";
import type { Renderer } from "./renderer.ts";

interface MemberFile<Q extends z.ZodObject> {
  name: string;
  /** صلاحية الشاشة نفسها، فوق صلاحية التنزيل. تكفي واحدة منها */
  powers: readonly [MemberPower, ...MemberPower[]];
  /** فيه بيانات زبائن، فيدخل في حد اليوم للتاجر كله */
  hasCustomers?: boolean;
  /** رفعه هو ويعود إليه، فلا يخرج به جديد ولا يحتاج صلاحية التنزيل */
  isReturned?: true;
  query: Q;
  read: (member: Member, query: z.output<Q>, maxRows: number) => Promise<Content>;
}

const format = z.enum(EXPORT_FORMATS, "اختر Excel أو PDF");

/** التاجر يقرأ «طلب» في ملفه كما في شاشته. ما كتبه إنسان يبقى بكلماته */
const inMerchantWords = ({ title, sheets, ...rest }: Content): Content => ({
  ...rest,
  title: inOrderWords(title),
  sheets: sheets.map((sheet) => ({
    ...sheet,
    title: inOrderWords(sheet.title),
    columns: sheet.columns.map((column) => ({ ...column, label: inOrderWords(column.label) })),
    rows: sheet.rows.map((row) =>
      row.map((cell) => (typeof cell === "string" ? oursInOrderWords(cell) : cell)),
    ),
  })),
});

/** الحد للحساب كله، فلا يزيد بإضافة موظفين. سجله هو العدّاد */
export async function assertWithinDay(tx: Tx, merchantId: number, name: string, rows: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('merchant_files'), ${merchantId})`);
  const used = onlyRow(
    await tx
      .select({
        files: sql<number>`count(*)::int`,
        rows: sql<number>`coalesce(sum((${auditLog.after}->>'rows')::int), 0)::int`,
      })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.merchantId, merchantId),
          eq(auditLog.action, "export.downloaded"),
          eq(auditLog.entityId, name),
          gte(auditLog.at, startOfToday()),
        ),
      ),
  );
  if (used.files >= EXPORT_LIMITS.dayFiles || used.rows + rows > EXPORT_LIMITS.dayRows) {
    throw new AppError(429, "exports_limit", "وصل حسابكم حد التنزيل اليوم. جرّب غداً");
  }
}

export class MemberExporter {
  readonly #db: Db;
  readonly #renderer: Renderer;

  constructor(db: Db, renderer: Renderer) {
    this.#db = db;
    this.#renderer = renderer;
  }

  route<Q extends z.ZodObject>(app: App, file: MemberFile<Q>): void {
    const { name, powers, hasCustomers = false, isReturned = false } = file;
    app.get(
      `/api/exports/${name}`,
      {
        onRequest: isReturned ? allowMember(...powers) : allowMember("exports.download"),
        schema: { querystring: file.query.extend({ format }) },
      },
      async (request, reply) => {
        const member = memberOf(request);
        if (!powers.some((power) => memberCan(member, power))) throw forbidden("ليست لديك صلاحية");
        const query = request.query as z.output<Q> & { format: z.output<typeof format> };
        const { directRows, label } = FORMATS[query.format];
        const read = await file.read(member, query, directRows);
        // ما يعود إلينا تبقى أعمدته بأسمائها، فنعرفها حين يرفعه
        const content = isReturned ? read : inMerchantWords(read);
        if (!fits(content, directRows)) throw tooLong(label, directRows);
        const { fullName, merchantName, merchantId, branchId } = member;
        const description = { about: [], filters: "", place: merchantName };
        const by = { fullName, at: new Date(), stamp: null };
        const { document, fileName } = documentOf(content, description, by);
        const { bytes, extension } = await this.#renderer.render(document, query.format);
        const rows = countRows(content);
        await this.#db.asMember(member, async (tx) => {
          if (hasCustomers) await assertWithinDay(tx, merchantId, name, rows);
          await writeAudit(tx, metaOf(request), {
            ...{ actor: null, member, merchantId, branchId },
            action: "export.downloaded",
            entity: { id: name, label: content.title },
            after: { format: label, rows },
          });
        });
        return sendFile(reply, { bytes, fileName: `${fileName}.${extension}` });
      },
    );
  }
}
