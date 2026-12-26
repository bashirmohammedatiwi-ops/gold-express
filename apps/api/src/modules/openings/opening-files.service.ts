/** ملفات النقل: كل رفع يُفحص مع بقية الدفعة ولا يدخل منه شيء، وحسابات التجار تُنشأ من ملفهم */
import {
  counted,
  OPENING_LIMITS,
  type OpeningFields,
  type OpeningFileKind,
  type OpeningMerchants,
  type OpeningRow,
  placeKey,
  readOpeningFile,
  shipmentNumber,
} from "@dahab/shared";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  merchants,
  openingFiles,
  openingRows,
  type openings,
  stores,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { newTrackingToken } from "../../lib/crypto.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import { TableReader } from "../../lib/tables/table-reader.ts";
import { MerchantsService } from "../merchants/merchants.service.ts";
import { StoresService, storesOf } from "../merchants/stores.service.ts";
import { checkOpening } from "./opening-check.ts";
import { type FileRow, readableRows, saveProblems } from "./opening-rows.ts";
import { rejudgeScans } from "./opening-scans.ts";
import {
  labelOf,
  lockDraft,
  matchersOf,
  oneAtATime,
  openingFor,
  saveOpening,
  UNSIGNED,
} from "./opening-store.ts";

type Row = OpeningRow<OpeningFileKind>;

export class OpeningFiles {
  readonly #db: Db;
  readonly #reader = new TableReader();
  readonly #merchants: MerchantsService;
  readonly #stores: StoresService;

  constructor(db: Db) {
    this.#db = db;
    this.#merchants = new MerchantsService(db);
    this.#stores = new StoresService(db);
  }

  /** ملف جديد يحل محل الذي قبله من نوعه */
  async receive(
    actor: Actor,
    { id, kind }: { id: number; kind: OpeningFileKind },
    { bytes, name }: { bytes: Buffer; name: string },
    meta: RequestMeta,
  ): Promise<void> {
    await this.#db.asActor(actor, (tx) => openingFor(tx, actor, id));
    const rows = rowsIn(kind, await this.#reader.lines(bytes));
    await this.#db.asActor(actor, async (tx) => {
      await oneAtATime(tx);
      const opening = await lockDraft(tx, actor, id);
      if ((await matchersOf(tx, opening)).includes(actor.id)) {
        throw forbidden("أدخلت أرقام المطابقة لهذا الفرع، فيرفع ملفاته غيرك");
      }
      await elevated(tx, async () => {
        const reserved = await reservedIn(tx, id, kind);
        await tx
          .delete(openingFiles)
          .where(and(eq(openingFiles.openingId, id), eq(openingFiles.kind, kind)));
        await tx.insert(openingFiles).values({
          ...{ openingId: id, kind, name },
          ...{ uploadedBy: actor.id, uploadedByName: actor.fullName },
        });
        await insertRows(tx, { openingId: id, kind, rows, reserved });
        await recheck(tx, opening);
      });
      await saveOpening(tx, id, { ...UNSIGNED, missingDecision: null, missingDecidedBy: null });
      await writeAudit(tx, meta, {
        ...{ actor, action: "opening.uploaded", branchId: opening.branchId },
        entity: await labelOf(tx, opening),
        after: { file: name, rows: rows.length },
      });
    });
  }

  /**
   * حساب لكل تاجر في الملف ليس له حساب، ومتاجره. كل واحد وحده: من تعذّر يعود سببه، ومن أُنشئ
   * يُعرف بعدها برقمه أو هاتفه فلا يتكرر.
   */
  async createMerchants(actor: Actor, id: number, meta: RequestMeta): Promise<OpeningMerchants> {
    const { branchId, rows } = await this.#db.asActor(actor, async (tx) => {
      const opening = await openingFor(tx, actor, id);
      const { merchants: rows } = await elevated(tx, () => readableRows(tx, id));
      return { branchId: opening.branchId, rows };
    });
    const refused: OpeningMerchants["refused"] = [];
    const isNew = new Set<number>();
    const waiting = await this.#db.asSystem((tx) => withoutAccounts(tx, branchId, rows));
    let left = waiting.length;
    for (const row of waiting) {
      if (isNew.size === AT_ONCE) break;
      left -= 1;
      try {
        const merchant = await this.#merchantOf(actor, branchId, row, meta);
        if (merchant.isNew) isNew.add(merchant.id);
        await this.#addStore(actor, branchId, merchant.id, row, meta);
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        refused.push({ line: row.line, message: error.message });
      }
    }
    await this.#db.asActor(actor, async (tx) => {
      await oneAtATime(tx);
      const opening = await lockDraft(tx, actor, id);
      await elevated(tx, () => recheck(tx, opening));
      await writeAudit(tx, meta, {
        ...{ actor, action: "opening.merchants_created", branchId },
        entity: await labelOf(tx, opening),
        after: { created: isNew.size, refused: refused.length },
      });
    });
    return { created: isNew.size, refused, left };
  }

  async #merchantOf(
    actor: Actor,
    branchId: number,
    { fields: { oldNumber, name, phone, store, address } }: FileRow<"merchants">,
    meta: RequestMeta,
  ): Promise<{ id: number; isNew: boolean }> {
    const find = () =>
      this.#db.asSystem((tx) =>
        tx
          .select()
          .from(merchants)
          .where(sql`${merchants.oldNumber} = ${oldNumber} or ${merchants.phone} = ${phone}`),
      );
    const known = (await find()).toSorted(
      (a, b) => Number(b.oldNumber === oldNumber) - Number(a.oldNumber === oldNumber),
    )[0];
    if (known && known.branchId !== branchId) {
      throw new AppError(409, "merchant_elsewhere", "حساب هذا الهاتف في فرع آخر");
    }
    const id =
      known?.id ??
      (
        await this.#merchants.create(
          actor,
          {
            name,
            phone,
            branchId,
            address: store ? null : address,
            goodsType: null,
            allowOpen: false,
          },
          meta,
        )
      ).id;
    await this.#db.asSystem((tx) =>
      tx
        .update(merchants)
        .set({ oldNumber })
        .where(and(eq(merchants.id, id), isNull(merchants.oldNumber))),
    );
    return { id, isNew: !known };
  }

  async #addStore(
    actor: Actor,
    branchId: number,
    merchantId: number,
    { fields: { store: name, address } }: FileRow<"merchants">,
    meta: RequestMeta,
  ): Promise<void> {
    if (name === null) return;
    const his = await this.#db.asActor(actor, (tx) => storesOf(tx, merchantId));
    if (his.some((store) => placeKey(store.name) === placeKey(name))) return;
    await this.#stores.create(actor, merchantId, { name, branchId, address }, meta);
  }
}

/** حسابات كل ضغطة، حتى لا ينقطع الطلب في ملف فيه آلاف التجار */
const AT_ONCE = 300;

/** من بقي بلا حساب أو بلا متجر، فلا تُعاد الأسطر التي انتهت */
async function withoutAccounts(tx: Tx, branchId: number, rows: FileRow<"merchants">[]) {
  const made = await tx
    .select({ oldNumber: merchants.oldNumber, store: stores.name })
    .from(merchants)
    .leftJoin(stores, eq(stores.merchantId, merchants.id))
    .where(
      and(
        eq(merchants.branchId, branchId),
        eq(
          merchants.oldNumber,
          sql`any(${sql.param(rows.map((r) => r.fields.oldNumber))}::text[])`,
        ),
      ),
    );
  const keyOf = (oldNumber: string | null, store: string | null) =>
    `${oldNumber} ${store === null ? "" : placeKey(store)}`;
  const done = new Set(
    made.flatMap(({ oldNumber, store }) => [keyOf(oldNumber, null), keyOf(oldNumber, store)]),
  );
  return rows.filter(({ fields }) => !done.has(keyOf(fields.oldNumber, fields.store)));
}

function rowsIn(kind: OpeningFileKind, lines: string[][]): Row[] {
  const read = readOpeningFile(kind, lines);
  if ("missing" in read) {
    throw invalidField("file", `لا يوجد عمود «${read.missing}». استعمل القالب كما هو`);
  }
  const { rows } = read;
  if (rows.length > OPENING_LIMITS.rows) {
    const most = counted(OPENING_LIMITS.rows, "line", "object");
    throw invalidField("file", `في الملف أكثر من ${most}`);
  }
  return rows;
}

/** ما على ملصق الشحنة عندنا، بالرقم القديم */
type Reserved = Map<string, Pick<FileRow<"shipments">, "number" | "trackingToken">>;

/** يبقى للشحنة إذا رُفع الملف مرة أخرى: قد يكون ملصقها طُبع */
async function reservedIn(tx: Tx, openingId: number, kind: OpeningFileKind): Promise<Reserved> {
  if (kind !== "shipments") return new Map();
  const rows = await tx
    .select()
    .from(openingRows)
    .where(and(eq(openingRows.openingId, openingId), eq(openingRows.kind, kind)));
  return new Map(rows.flatMap((row) => (row.oldNumber ? [[row.oldNumber, row]] : [])));
}

interface NewRows {
  openingId: number;
  kind: OpeningFileKind;
  rows: Row[];
  reserved: Reserved;
}
async function insertRows(tx: Tx, { openingId, kind, rows, reserved }: NewRows): Promise<void> {
  const oldNumber = ({ fields }: Row) =>
    kind === "shipments" || kind === "dues" || kind === "disputes"
      ? ((fields as OpeningFields["dues"] | null)?.oldNumber ?? null)
      : null;
  const wanted = kind === "shipments" ? rows.filter((row) => oldNumber(row) !== null) : [];
  const unnamed = wanted.filter((row) => !reserved.has(oldNumber(row) ?? ""));
  const { rows: next } = await tx.execute<{ n: string }>(
    sql`select nextval('shipment_number_seq') as n from generate_series(1, ${unnamed.length}::int)`,
  );
  for (const [index, row] of unnamed.entries()) {
    const number = shipmentNumber(Number(next[index]?.n));
    reserved.set(oldNumber(row) ?? "", { number, trackingToken: newTrackingToken() });
  }
  const values = rows.map((row) => ({
    ...{ line: row.line, cells: row.cells, fields: row.fields, problem: row.problem },
    old_number: oldNumber(row),
    number: reserved.get(oldNumber(row) ?? "")?.number ?? null,
    tracking_token: reserved.get(oldNumber(row) ?? "")?.trackingToken ?? null,
  }));
  await tx.execute(sql`
    insert into opening_rows (opening_id, kind, line, cells, fields, problem, old_number, number,
      tracking_token)
    select ${openingId}, ${kind}, line, cells, fields, problem, old_number, number,
      tracking_token
    from jsonb_to_recordset(${JSON.stringify(values)}::jsonb) as v (line integer, cells jsonb,
      fields jsonb, problem text, old_number text, number text, tracking_token text)`);
}

/** كل تغيير في ملف قد يصلح سطراً في غيره أو يفسده، فتُفحص الدفعة كلها */
export async function recheck(tx: Tx, opening: typeof openings.$inferSelect): Promise<void> {
  const { rows } = await checkOpening(tx, opening, await readableRows(tx, opening.id));
  await saveProblems(tx, opening.id, rows);
  await rejudgeScans(tx, opening.id);
}

/** بعد 90 يوماً من الفتح أو الإلغاء، وبعد أن تُغلق آخر قضية منه: فيها هواتف زبائن وأرصدة تجار */
const KEPT_DAYS = 90;
export const deleteOldFiles = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const { rows } = await tx.execute<{ id: number }>(sql`
      update openings o set files_deleted_at = now()
      where o.files_deleted_at is null and o.approved_at is not null
        and greatest(o.approved_at, o.cancelled_at) < now() - make_interval(days => ${KEPT_DAYS})
        and not exists (select 1 from cases c where c.closed_at is null and (c.opening_id = o.id
          or c.shipment_id in (select shipment_id from moved_shipments where opening_id = o.id)))
      returning o.id`);
    const ids = rows.map(({ id }) => id);
    // اسم الملف ومن رفعه يبقيان: من رفع لا يؤكد رصيداً بعدها، ولو بعد سنة
    if (ids.length > 0) await tx.delete(openingRows).where(inArray(openingRows.openingId, ids));
  });
