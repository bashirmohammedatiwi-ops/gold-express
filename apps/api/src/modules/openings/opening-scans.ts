/** ليلة النقل: كل قطعة تُمسح أمام الملفات، من أي فرع هي فيه */
import {
  normalizeCode,
  OPENING_SCAN_LABELS,
  type OpeningScan,
  type OpeningScanResult,
  type openingScanBody,
} from "@dahab/shared";
import { and, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { branches, openingRows, openingScans, openings, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { branchesInScope } from "../../lib/scope.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import { carriersIn } from "./opening-world.ts";

const IS_WAITING = inArray(openings.status, ["draft", "signed"]);

interface Seen {
  opening: Pick<OpeningRecord, "id">;
  result: OpeningScanResult;
  /** رقمها القديم، ولو مُسح ملصقها الجديد */
  code: string;
  number: string | null;
  recipientName: string | null;
}

export class OpeningScans {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  scan(actor: Actor, input: z.output<typeof openingScanBody>): Promise<OpeningScan> {
    return this.#db.asActor(actor, async (tx) => {
      const { branchId, courierId } = input;
      const code = normalizeCode(input.code);
      const isHis = and(eq(branches.id, branchId), branchesInScope(actor));
      if ((await tx.$count(branches, isHis)) === 0)
        throw invalidField("branchId", "الفرع غير موجود");
      return elevated(tx, async () => {
        const seen = await findPiece(tx, code, branchId);
        // الموافقة تقفل الدفعة ثم تقرأ ما مُسح، فلا تدخل قطعة بعدها
        await assertWaiting(tx, seen.opening.id);
        const courier = courierId === null ? null : await courierOf(tx, branchId, courierId);
        const values = {
          ...{ branchId, courierId, courierName: courier?.fullName ?? null },
          ...{ scannedBy: actor.id, scannedByName: actor.fullName, scannedAt: new Date() },
          result: seen.result,
        };
        const { isAgain } = onlyRow(
          await tx
            .insert(openingScans)
            .values({ ...values, openingId: seen.opening.id, code: seen.code })
            .onConflictDoUpdate({
              target: [openingScans.openingId, openingScans.code],
              set: values,
            })
            .returning({ isAgain: sql<boolean>`xmax <> 0` }),
        );
        const { result, number, recipientName } = seen;
        const message = OPENING_SCAN_LABELS[result];
        return { result, isAgain, number, recipientName, message };
      });
    });
  }
}

async function findPiece(tx: Tx, code: string, branchId: number): Promise<Seen> {
  const [known] = await tx
    .select()
    .from(openingRows)
    .innerJoin(openings, eq(openings.id, openingRows.openingId))
    .where(
      and(
        IS_WAITING,
        inArray(openingRows.kind, ["shipments", "dues", "disputes"]),
        or(eq(openingRows.oldNumber, code), eq(openingRows.number, code)),
      ),
    )
    // الشحنة قبل ما دُفع عنها
    .orderBy(sql`${openingRows.kind} <> 'shipments'`)
    .limit(1);
  if (known) {
    const { kind, oldNumber, number, fields } = known.opening_rows;
    const isOpen = kind === "shipments";
    return {
      opening: known.openings,
      result: isOpen ? "in_file" : "delivered",
      ...{ code: oldNumber ?? code, number },
      recipientName: isOpen && fields && "phone" in fields ? fields.name : null,
    };
  }
  const isOurs: SQL | undefined = or(eq(shipments.number, code), eq(shipments.oldNumber, code));
  if ((await tx.$count(shipments, isOurs)) > 0) {
    throw new AppError(409, "already_ours", "هذه شحنة على الجديد، فلا تُمسح مع النقل");
  }
  const [own] = await tx
    .select({ id: openings.id })
    .from(openings)
    .where(and(eq(openings.branchId, branchId), IS_WAITING));
  if (!own) throw notFound("هذا الرقم في ملفات الفروع المنتقلة");
  return { opening: own, result: "unknown", code, number: null, recipientName: null };
}

async function assertWaiting(tx: Tx, id: number): Promise<void> {
  const [row] = await tx
    .select({ id: openings.id })
    .from(openings)
    .where(and(eq(openings.id, id), IS_WAITING))
    .for("share");
  if (!row) throw new AppError(409, "opening_ended", "انتهى المسح، ووافقت الإدارة على النقل");
}

async function courierOf(tx: Tx, branchId: number, id: string) {
  const courier = (await carriersIn(tx, branchId)).find((one) => one.id === id);
  if (!courier) throw invalidField("courierId", "المندوب ليس في هذا الفرع");
  return courier;
}

/** ملف جديد قد يعرف قطعة كانت مجهولة. ما مُسح يبقى، وحكمه من الملف الأخير */
export const rejudgeScans = (tx: Tx, openingId: number) =>
  tx.execute(sql`
    update opening_scans s set result = v.result
    from (
      select s.code, case when bool_or(r.kind = 'shipments') then 'in_file'
        when count(r.kind) > 0 then 'delivered' else 'unknown' end as result
      from opening_scans s left join opening_rows r on r.opening_id = s.opening_id
        and r.old_number = s.code and r.kind in ('shipments', 'dues', 'disputes')
      where s.opening_id = ${openingId} group by s.code
    ) v
    where s.opening_id = ${openingId} and s.code = v.code and s.result <> v.result`);
