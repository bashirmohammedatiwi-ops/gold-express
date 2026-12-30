/** ملصقات ليلة النقل: رقمنا المحجوز لكل قطعة مُسحت، قبل أن تدخل الشحنة. بعد الموافقة تُطبع كغيرها */
import { GOVERNORATES } from "@dahab/shared";
import { and, eq, inArray } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { areas, branches, openingRows, openingScans, openings } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import { branchesInScope } from "../../lib/scope.ts";
import type { Label } from "../labels/label-data.ts";
import { checkOpening, type MovedShipment } from "./opening-check.ts";
import { type FileRow, type OpeningRecord, readable } from "./opening-rows.ts";

type Piece = FileRow<"shipments">;

/** بترتيب الأرقام المطلوبة، وهو ترتيب المسح والكومة. ولا يطبع أحد إلا ما مُسح في نطاقه */
export function openingLabels(db: Db, actor: Actor, numbers: readonly string[]): Promise<Label[]> {
  return db.asActor(actor, async (tx) => {
    const mine = await tx.select({ id: branches.id }).from(branches).where(branchesInScope(actor));
    return elevated(tx, async () => {
      const scanned = await scannedPieces(
        tx,
        mine.map(({ id }) => id),
        numbers,
      );
      const labels = new Map<string, Label>();
      // قطعة من ملف فرع آخر قد تكون هنا، فلكل دفعة فحصها
      for (const [first, ...rest] of Map.groupBy(scanned, (one) => one.opening.id).values()) {
        if (!first) continue;
        const pieces = [first, ...rest].map(({ piece }) => piece);
        for (const label of await labelsOf(tx, first.opening, pieces)) {
          labels.set(label.number, label);
        }
      }
      return numbers.flatMap((number) => labels.get(number) ?? []);
    });
  });
}

async function scannedPieces(tx: Tx, places: number[], numbers: readonly string[]) {
  const found = await tx
    .select({ row: openingRows, opening: openings })
    .from(openingRows)
    .innerJoin(openings, eq(openings.id, openingRows.openingId))
    .innerJoin(
      openingScans,
      and(
        eq(openingScans.openingId, openingRows.openingId),
        eq(openingScans.code, openingRows.oldNumber),
        inArray(openingScans.branchId, places),
      ),
    )
    .where(and(eq(openingRows.kind, "shipments"), inArray(openingRows.number, [...numbers])));
  if (found.length !== numbers.length) throw notFound("بعض الشحنات");
  if (found.some(({ opening }) => opening.status !== "draft" && opening.status !== "signed")) {
    throw new AppError(409, "opening_ended", "انتهت ليلة النقل. يُطبع الملصق من صفحة الشحنة");
  }
  return found.map(({ row, opening }) => ({ opening, piece: readable<"shipments">(row) }));
}

/** سطر عليه ملاحظة لا يوقف الطباعة: رقمه ثابت، وتُكتب «؟» مكان ما لم نعرفه بعد */
async function labelsOf(tx: Tx, opening: OpeningRecord, pieces: Piece[]): Promise<Label[]> {
  const none = { merchants: [], staff: [], dues: [], disputes: [] };
  const { shipments: moved } = await checkOpening(tx, opening, { ...none, shipments: pieces });
  const known = new Map(moved.map((one) => [one.row, one]));
  const areaIds = moved.map(({ areaId }) => areaId);
  const places = await tx
    .select({ id: areas.id, name: areas.name, code: branches.code })
    .from(areas)
    .innerJoin(branches, eq(branches.id, areas.branchId))
    .where(inArray(areas.id, areaIds));
  const placeOf = (one: MovedShipment | undefined) => places.find(({ id }) => id === one?.areaId);
  return pieces.map((piece) => {
    const { fields, number, trackingToken } = piece;
    if (number === null || trackingToken === null) {
      throw new Error(`opening ${opening.id} line ${piece.line} has no reserved number`);
    }
    const one = known.get(piece);
    return {
      ...{ number, trackingToken, reference: null, recipientName: fields.name, secondPhone: null },
      storeName: null,
      createdDay: null,
      merchantName: one?.merchant.name ?? `التاجر ${fields.merchant}`,
      governorate: GOVERNORATES[fields.province],
      ...{ areaName: placeOf(one)?.name ?? null, destinationCode: placeOf(one)?.code ?? null },
      ...{ address: fields.address, codAmount: fields.cash, pieces: fields.pieces },
      allowOpen: one?.merchant.allowOpen ?? false,
      ...{ goods: null, parcel: null },
      // من يلصقه يطابقه مع الملصق القديم
      notes: `رقمها القديم ${fields.oldNumber}`,
    };
  });
}
