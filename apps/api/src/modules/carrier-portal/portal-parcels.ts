/** شحناتنا عند الشركة كما تراها من بوابتها. تُقرأ من carrier_portal_parcels وحده */
import {
  type PortalCounts,
  type PortalParcel,
  type PortalParcelFile,
  type PortalSaying,
  type PortalView,
  type portalParcelsQuery,
  SIDE_STATES,
  sayingsAt,
  wordsOfCode,
} from "@dahab/shared";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  lt,
  ne,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { z } from "zod";
import { elevated, type Tx } from "../../db/client.ts";
import {
  carrierParcels,
  carrierUpdates,
  photos,
  carrierPortalParcels as seen,
  shipmentPhotos,
  shipments,
} from "../../db/schema/index.ts";
import { type CarrierUser, tellsHere } from "../../lib/carrier-user.ts";
import { notFound } from "../../lib/errors.ts";
import { PAGE, pageOf } from "../../lib/page.ts";

type Row = typeof seen.$inferSelect;
/** ساعات بعد أن تنتهي تكفي لصورة نسيها أو تأخر اتصالها */
const PHOTO_HOURS = 24;

const isDue = and(
  eq(seen.place, "with_you"),
  sql`${seen.postponedTo} <= (now() at time zone 'Asia/Baghdad')::date`,
);
const VIEWS: Record<PortalView, SQL | undefined> = {
  waiting: eq(seen.status, "given"),
  with_you: and(eq(seen.status, "held"), eq(seen.place, "with_you")),
  due: and(eq(seen.status, "held"), isDue),
  to_return: and(eq(seen.status, "held"), eq(seen.place, "to_return")),
  on_way_back: and(eq(seen.status, "held"), eq(seen.place, "on_way_back")),
  ended: eq(seen.status, "ended"),
  all: undefined,
};
/** ما ينتظر عملاً: الأقدم أولاً. وما انتهى: الأحدث أولاً */
const NEWEST_FIRST: readonly PortalView[] = ["ended", "all"];

export async function countsOf(tx: Tx): Promise<PortalCounts> {
  const at = (where: SQL | undefined) => sql<number>`count(*) filter (where ${where})::int`;
  const [counts] = await tx
    .select({
      waiting: at(eq(seen.place, "waiting")),
      with_you: at(eq(seen.place, "with_you")),
      due: at(isDue),
      to_return: at(eq(seen.place, "to_return")),
      on_way_back: at(eq(seen.place, "on_way_back")),
    })
    .from(seen)
    .where(or(eq(seen.status, "given"), eq(seen.status, "held")));
  return counts ?? { waiting: 0, with_you: 0, due: 0, to_return: 0, on_way_back: 0 };
}

/** رقم كامل لكل ما مر بها. وجزء من رقم أو اسم أو هاتف لما عندها فقط، فما انتهى لا زبون له هنا */
async function matching(tx: Tx, search: string): Promise<SQL | undefined> {
  const isThis = eq(seen.number, search);
  if ((await tx.$count(seen, isThis)) > 0) return isThis;
  const part = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  return and(
    ne(seen.status, "ended"),
    or(
      ilike(seen.number, part),
      ilike(seen.recipientName, part),
      ilike(seen.recipientPhone, part),
      ilike(seen.recipientPhone2, part),
    ),
  );
}

type Asked = z.output<typeof portalParcelsQuery>;
/**
 * آخر سطر في الصفحة. العرض بحاجز أمني، فلا يقف PostgreSQL بعد صفحة بل يقرأ كل ما انتهى منذ
 * سنين ثم يرتبه. نعطيه أين يقف، ويبقى هو من يقول ما تراه الشركة.
 */
async function floorOf(
  tx: Tx,
  { carrierId }: Pick<CarrierUser, "carrierId">,
  { view, governorate, cursor }: Asked,
  size: number,
): Promise<SQL | undefined> {
  const [last] = await elevated(tx, () =>
    tx
      .select({ id: carrierParcels.id })
      .from(carrierParcels)
      .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
      .where(
        and(
          eq(carrierParcels.carrierId, carrierId),
          view === "ended"
            ? eq(carrierParcels.status, "ended")
            : inArray(carrierParcels.status, ["given", "held", "ended"]),
          governorate && eq(shipments.governorate, governorate),
          cursor ? lt(carrierParcels.id, cursor) : undefined,
        ),
      )
      .orderBy(desc(carrierParcels.id))
      .offset(size)
      .limit(1),
  );
  return last && gte(seen.id, last.id);
}

export async function parcelsOf(
  tx: Tx,
  user: Pick<CarrierUser, "carrierId">,
  asked: Asked,
  size = PAGE,
): Promise<{ items: PortalParcel[]; nextCursor: number | null }> {
  const { view, governorate, search, cursor } = asked;
  const isNewest = NEWEST_FIRST.includes(view);
  const rows = await tx
    .select()
    .from(seen)
    .where(
      and(
        VIEWS[view],
        governorate && eq(seen.governorate, governorate),
        search ? await matching(tx, search) : undefined,
        cursor ? (isNewest ? lt : gt)(seen.id, cursor) : undefined,
        isNewest && !search ? await floorOf(tx, user, asked, size) : undefined,
      ),
    )
    .orderBy(isNewest ? desc(seen.id) : asc(seen.id))
    .limit(size + 1);
  const page = pageOf(rows, ({ id }) => id, size);
  return { items: page.items.map(parcelView), nextCursor: page.nextCursor };
}

export async function parcelRow(tx: Tx, number: string): Promise<Row> {
  // خرجت إليها مرة ورجعت، ثم خرجت ثانية: الأحدث
  const [row] = await tx
    .select()
    .from(seen)
    .where(eq(seen.number, number))
    .orderBy(desc(seen.id))
    .limit(1);
  if (!row) throw notFound("الشحنة");
  return row;
}

/**
 * ما بيدهم بأرقامه، ليُعاد إلينا. ما رجع من شحنة أخذ الزبون بعضها يحمل ملصقها هي، فرقمها يعني
 * القسم الذي بقي عندهم.
 */
export async function heldOf(tx: Tx, numbers: readonly string[]): Promise<Map<string, Row>> {
  const named = await tx
    .select()
    .from(seen)
    .where(inArray(seen.number, [...numbers]))
    .orderBy(asc(seen.id));
  // خرجت مرتين: الأحدث يأخذ مكان ما قبله
  const found = new Map(named.map((row) => [row.number, row]));
  const over = [...found.values()].filter(({ place }) => place === "ended");
  if (over.length === 0) return found;
  const whole = sql<string>`regexp_replace(${seen.number}, '-R[0-9]+$', '')`;
  const parts = await tx
    .select()
    .from(seen)
    .where(
      and(
        eq(seen.status, "held"),
        eq(seen.isPart, true),
        inArray(
          whole,
          over.map(({ number }) => number),
        ),
      ),
    )
    // ما لم يُعَد بعد أولى بالرقم مما أُعيد
    .orderBy(asc(eq(seen.place, "to_return")), desc(seen.id));
  for (const row of parts) found.set(row.number.replace(/-R\d+$/, ""), row);
  return found;
}

/** لماذا لا يُسجل أنها أُعيدت إلينا */
export function whyNotBack(row: Pick<Row, "place" | "state"> | undefined): string {
  if (!row) return "ليست من شحناتكم عندنا";
  switch (row.place) {
    case "waiting":
      return "أكّدوا استلامها أولاً";
    case "with_you":
      return "ما زالت للتوصيل. افتحوها وسجّلوا أنها لن تُسلَّم، ثم أعيدوها";
    default:
      return row.state === "returned"
        ? "وصلت مخزننا من قبل وانتهت عندكم"
        : `انتهت عندكم: ${SIDE_STATES[row.state]}`;
  }
}

export async function parcelFile(
  tx: Tx,
  user: CarrierUser,
  number: string,
): Promise<PortalParcelFile> {
  const row = await parcelRow(tx, number);
  const updates = await tx
    .select()
    .from(carrierUpdates)
    .where(eq(carrierUpdates.parcelId, row.id))
    .orderBy(desc(carrierUpdates.id));
  const sent = await elevated(tx, () =>
    tx
      .select({ sentAt: photos.sentAt })
      .from(shipmentPhotos)
      .innerJoin(photos, eq(photos.id, shipmentPhotos.photoId))
      .where(and(eq(shipmentPhotos.shipmentId, row.shipmentId), isNotNull(photos.carrierUserId)))
      .orderBy(asc(photos.id)),
  );
  const tells = tellsHere(user);
  return {
    ...parcelView(row),
    can: {
      receive: tells && row.place === "waiting",
      say: tells ? sayingsAt(row.place, row) : [],
      photo: tells && takesPhoto(row),
    },
    photos: sent.map(({ sentAt }) => ({ sentAt: sentAt.toISOString() })),
    history: updates.map((update) => {
      const words = wordsOfCode(update.code);
      return {
        ...{ id: update.id, at: update.saidAt.toISOString() },
        ...{ saying: words?.saying ?? null, reason: words?.reason ?? null },
        ...{ amount: update.amount, postponedTo: update.postponedTo, byName: update.byName },
        // قد يكون فيها اسم الزبون أو عنوانه
        note: row.recipientName === null ? null : update.note,
        problem: update.status === "refused" ? refusalOf(words?.saying) : null,
      };
    }),
  };
}

/** ما لم يُطبَّق مما قالته، بكلام لها. سببه الكامل يراه من يتابع عندنا */
export function refusalOf(saying: PortalSaying | undefined): string {
  if (saying === "partial") {
    return "نتصل بالتاجر ليوافق على المبلغ. الشحنة عندكم حتى نسجلها نحن";
  }
  return saying === "delivered"
    ? "المبلغ غير المتفق عليه مع التاجر. نراجعه معه، ثم نسجلها نحن"
    : "وصلنا ما كتبتم ولم يُسجل. يتصل بكم موظفنا";
}

export const takesPhoto = ({ place, endedAt, isPart }: Row): boolean =>
  !isPart &&
  (place === "with_you" ||
    (endedAt !== null && endedAt.getTime() > Date.now() - PHOTO_HOURS * 3_600_000));

export function parcelView(row: Row): PortalParcel {
  const words = row.lastCode === null ? null : wordsOfCode(row.lastCode);
  return {
    ...{ id: row.id, number: row.number, place: row.place, state: row.state },
    ...{ governorate: row.governorate, areaName: row.areaName, cod: row.cod },
    ...{ pieces: row.pieces, isPart: row.isPart, postponedTo: row.postponedTo },
    wasTried: row.wasTried,
    givenAt: row.givenAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    said: words && row.heardAt && { ...words, at: row.heardAt.toISOString() },
    customer:
      row.recipientName === null || row.recipientPhone === null
        ? null
        : {
            ...{ name: row.recipientName, phone: row.recipientPhone },
            ...{ phone2: row.recipientPhone2, address: row.address ?? "" },
            ...{ goods: row.description, notes: row.notes, allowOpen: row.allowOpen ?? false },
          },
  };
}
