/** الشحنة التي أمام الماسح: من رقمنا، أو القديم، أو رقم شركة التوصيل، أو وصل التاجر */
import { OUR_NUMBER, type ParcelChoice, SCAN_REFUSALS, usesOldSystem } from "@dahab/shared";
import { and, eq, inArray, ne, notInArray, or, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { branches, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import { IS_OPEN, shipmentsInScope } from "../../lib/scope.ts";
import { SHIPMENT_LOCK, type ShipmentRow } from "../shipments/shipment-row.ts";

export const refuse = (code: keyof typeof SCAN_REFUSALS, message: string = SCAN_REFUSALS[code]) =>
  new AppError(409, code, message);

/** ما رجع منها عليه ملصقها القديم، حتى يُطبع ملصقه */
async function inHand(tx: Tx, row: ShipmentRow): Promise<ShipmentRow> {
  if (row.status !== "partially_delivered") return row;
  const [part] = await tx
    .select()
    .from(shipments)
    .where(and(eq(shipments.splitFromId, row.id), IS_OPEN))
    .for(SHIPMENT_LOCK);
  return part ?? row;
}

/** أكثر من هذا لا يُقرأ على شاشة الماسح */
const MOST_CHOICES = 5;

type Elsewhere = Pick<ShipmentRow, "number" | "status"> & { branchName: string };

/** شحنة فرع آخر: يعرف العامل فرعها ورقمها، ولا يعرف صاحبها */
const strange = ({ number, branchName }: Elsewhere): ParcelChoice => ({
  code: OUR_NUMBER + number,
  ...{ number, branchName, recipientName: null, merchantName: null },
});
const known = ({ number, recipientName, merchantName }: ShipmentRow): ParcelChoice => ({
  code: OUR_NUMBER + number,
  ...{ number, branchName: null, recipientName, merchantName },
});

/**
 * الترتيب بالرقم نفسه، مكتوباً بحيث لا تمشي القاعدة على فهرسه. رقم واحد قد يكون على وصولات آلاف
 * التجار، ومع «أول ثمانية بالترتيب» كانت تمر على شحنات الشركة كلها بدل أن تقرأ ما عليه الرقم.
 */
const BY_ID = sql`${shipments.id} + 0`;

/** القفل بترتيب رقم السجل للجميع، والعرض يقدّم الملصقات على وصولات التجار. */
function priority(row: ShipmentRow, code: string) {
  if (row.number === code) return 0;
  if (row.oldNumber === code) return 1;
  return row.carrierNumber === code ? 2 : 3;
}

/**
 * كل ما قد يكون أمامه: رقمنا، والقديم، ووصل التاجر. الأرقام الثلاثة يضعها ثلاثة لا يعرف أحدهم أرقام
 * الآخر، فقد تتشابه. والوصل يبقى على شحنات سُلّمت من زمن، فلا تُعرض إذا كانت له شحنة مفتوحة.
 */
async function inScope(tx: Tx, actor: Actor, code: string): Promise<ShipmentRow[]> {
  const find = (where: SQL | undefined, limit = MOST_CHOICES + 1) =>
    tx
      .select()
      .from(shipments)
      .where(and(where, shipmentsInScope(actor)))
      .orderBy(BY_ID)
      .limit(limit)
      .for(SHIPMENT_LOCK);
  if (code.startsWith(OUR_NUMBER)) {
    return find(eq(shipments.number, code.slice(OUR_NUMBER.length)));
  }
  const byReference = eq(shipments.reference, code);
  // قد يشير الرقمان الفريدان إلى أصلين سُلّما جزئياً ويظهر راجعهما في النتائج نفسها.
  // نترك مكاناً لهما فوق الصف السادس الذي يكشف كثرة الخيارات بعد جمع المكرر.
  const matching = await find(
    or(
      eq(shipments.number, code),
      and(eq(shipments.oldNumber, code), ne(shipments.status, "cancelled")),
      // لا نعرض وصل تاجر منتهياً مع المفتوح، ورقم الشركة قد يُستعمل من جديد.
      and(IS_OPEN, or(eq(shipments.carrierNumber, code), byReference)),
    ),
    MOST_CHOICES + 1 + 2,
  );
  if (matching.length === 0) return find(byReference);
  return matching.sort((a, b) => priority(a, code) - priority(b, code));
}

/** ما عليه هذا الرقم وليس في نطاقه: رقمنا والقديم وحدهما. وصل تاجر في فرع آخر لا يدل على شيء */
const outOfScope = (tx: Tx, code: string, mine: number[]): Promise<Elsewhere[]> =>
  elevated(tx, () =>
    tx
      .select({ number: shipments.number, status: shipments.status, branchName: branches.name })
      .from(shipments)
      .innerJoin(branches, eq(branches.id, shipments.currentBranchId))
      .where(
        and(
          code.startsWith(OUR_NUMBER)
            ? eq(shipments.number, code.slice(OUR_NUMBER.length))
            : or(
                eq(shipments.number, code),
                and(eq(shipments.oldNumber, code), ne(shipments.status, "cancelled")),
              ),
          notInArray(shipments.id, mine),
        ),
      ),
  );

const ofAnotherBranch = ({ branchName, status }: Elsewhere) =>
  new AppError(
    409,
    "other_branch",
    status === "lost"
      ? `شحنة ${branchName}، ومسجلة مفقودة ويبحثون عنها. احتفظ بها وأخبر مديرك`
      : `شحنة ${branchName}، ولا تخص هذا الفرع`,
  );

function asking(code: "choose_parcel" | "is_it_this", choices: ParcelChoice[]): AppError {
  const error = refuse(code);
  error.choices = choices;
  return error;
}

const isOnLabel = ({ number, oldNumber, carrierNumber }: ShipmentRow, code: string) =>
  code.startsWith(OUR_NUMBER) || [number, oldNumber, carrierNumber].includes(code);

/**
 * في فرع يعمل بنظامين تُمسح أيضاً ملصقات النظام القديم، وقد يساوي رقم أحدها وصل تاجر عندنا.
 * فلا تتحرك شحنة بوصلها وحده قبل أن يقول من يمسحها إن الاسم هو الذي أمامه.
 */
const hasOldSystem = (tx: Tx, actor: Actor, { currentBranchId }: ShipmentRow): Promise<boolean> =>
  elevated(tx, async () => {
    const ends = await tx
      .select({ stage: branches.stage })
      .from(branches)
      .where(inArray(branches.id, [currentBranchId, actor.branchId ?? currentBranchId]));
    return ends.some(({ stage }) => usesOldSystem(stage));
  });

export async function findParcel(tx: Tx, actor: Actor, code: string): Promise<ShipmentRow> {
  const matching = await inScope(tx, actor, code);
  // بعد اختيار رقمنا الفريد صراحةً لا يوجد له نظير في فرع آخر.
  if (code.startsWith(OUR_NUMBER) && matching[0]) return inHand(tx, matching[0]);
  const mine = new Map<number, ShipmentRow>();
  for (const row of matching) {
    const parcel = await inHand(tx, row);
    mine.set(parcel.id, parcel);
  }
  // الأصل نفسه في نطاقه ولو كان الذي في يده قسمها الراجع
  const others = await outOfScope(
    tx,
    code,
    matching.map(({ id }) => id),
  );
  const choices = [...[...mine.values()].map(known), ...others.map(strange)];
  if (choices.length > MOST_CHOICES) throw refuse("many_matches");
  if (choices.length > 1) throw asking("choose_parcel", choices);
  const [found] = mine.values();
  if (found) {
    const isLabelled = matching.some((row) => isOnLabel(row, code));
    if (!isLabelled && (await hasOldSystem(tx, actor, found))) throw asking("is_it_this", choices);
    return found;
  }
  throw others[0] ? ofAnotherBranch(others[0]) : refuse("unknown_code");
}
