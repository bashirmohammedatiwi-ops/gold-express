/** هل المندوب في عمله الآن، وما الذي يربطه بفرعه */
import { counted } from "@dahab/shared";
import { and, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import {
  accounts,
  cashClosings,
  courierDays,
  handovers,
  shipments,
  users,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { isCoverLive } from "../../lib/covers.ts";
import { AppError } from "../../lib/errors.ts";
import { assertWorksAlone } from "./main-courier.ts";

/** قفل واحد لكل ما يغير يوم المندوب أو ما بعهدته. يُؤخذ بعد قفل الشحنات، لا قبله */
export const holdCourier = (tx: Tx, courierId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${courierId}, 0))`);

const isOpenDayOf = (courierId: string) =>
  and(eq(courierDays.courierId, courierId), isNull(courierDays.closedAt));

/** وافق على قائمته ولم يُقفل يومه */
export async function isAtWork(tx: Tx, courierId: string): Promise<boolean> {
  const [day] = await tx
    .select({ id: courierDays.id })
    .from(courierDays)
    .where(and(isOpenDayOf(courierId), isNotNull(courierDays.acceptedAt)));
  return day !== undefined;
}

/** أُقفل يومه بعد هذا التسليم، فثبتت نتيجته. ما سُلّم بعد آخر إقفال ينتظر الإقفال التالي */
export async function isDaySettled(tx: Tx, courierId: string, deliveredAt: Date): Promise<boolean> {
  const [last] = await tx
    .select({ closedAt: courierDays.closedAt })
    .from(courierDays)
    .where(and(eq(courierDays.courierId, courierId), isNotNull(courierDays.closedAt)))
    .orderBy(desc(courierDays.closedAt))
    .limit(1);
  return last?.closedAt ? last.closedAt >= deliveredAt : false;
}

export async function assertDayNotSettled(tx: Tx, courierId: string, deliveredAt: Date) {
  if (await isDaySettled(tx, courierId, deliveredAt)) {
    throw new AppError(409, "day_closed", "انتهى يوم المندوب بعد هذا التسليم، فلا يُصحح من هنا");
  }
}

/** لا يترك فرعه أو عمله وبعهدته شيء، وإلا لم يستطع أحد إقفال يومه */
export async function assertHoldsNothing(tx: Tx, courierId: string): Promise<void> {
  await holdCourier(tx, courierId);
  await assertWorksAlone(tx, courierId);
  await assertNoOpenCount(tx, courierId, "ينهيه مع التاجر أو يعيده إلى المخزن أولاً");
  const held = await tx.$count(shipments, eq(shipments.holderUserId, courierId));
  if (held > 0) {
    throw new AppError(
      409,
      "holds_shipments",
      `بعهدته ${counted(held, "shipment")}. تُعاد أو تُنقل إلى غيره أولاً`,
    );
  }
  if ((await tx.$count(courierDays, isOpenDayOf(courierId))) > 0) {
    throw new AppError(409, "day_open", "يومه مفتوح. أنهِه أولاً");
  }
  await assertHoldsNoCash(tx, courierId);
}

/** معه رواجع خرج بها إلى تاجر، أو شحنات عدّها عنده، ولم يُؤكد عددها */
export async function assertNoOpenCount(tx: Tx, courierId: string, hint: string): Promise<void> {
  const [open] = await elevated(tx, () =>
    tx
      .select({ id: handovers.id })
      .from(handovers)
      .where(
        and(
          eq(handovers.courierId, courierId),
          inArray(handovers.status, ["counting", "confirming"]),
        ),
      )
      .limit(1),
  );
  if (open) throw new AppError(409, "count_open", `كشف العد ${open.id} مفتوح. ${hint}`);
}

/** من يدخل نقد في صندوقه الآن. إذا نُقل أو أُنهيت تغطيته في هذه اللحظة ينتظر أحدهما الآخر، ثم يُرفض الثاني */
export async function holdDesk(tx: Tx, { id, role, branchId, coverId }: Actor): Promise<void> {
  await holdCourier(tx, id);
  if (coverId !== undefined) {
    if (await isCoverLive(tx, coverId)) return;
    throw new AppError(409, "moved", "انتهت تغطيتك لهذا الفرع. ارجع إلى عملك");
  }
  const [same] = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, id),
        eq(users.role, role),
        branchId === null ? isNull(users.branchId) : eq(users.branchId, branchId),
      ),
    );
  if (!same) throw new AppError(409, "moved", "تغير عملك. ادخل من جديد");
}

const HOLDS_CASH = {
  courier_cash: "عليه نقد لم يُعدّ. استلمه أولاً",
  cash_box: "في صندوقه نقد. يسلّمه لزميل، أو يورّده أولاً",
  old_cash: "عنده نقد من النظام القديم. يُضم إلى صندوقه أولاً",
  cash_in_transit: "باسمه نقد في الطريق. ينتظر وصوله أولاً",
} as const;

/** نقده يُعدّ في فرعه وبدوره. إذا تغير أحدهما ضاع من يعدّه، أو دخل صندوق فرع آخر */
async function assertHoldsNoCash(tx: Tx, userId: string): Promise<void> {
  const { held, counting } = await elevated(tx, async () => {
    const [account] = await tx
      .select({ kind: accounts.kind })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          inArray(accounts.kind, Object.keys(HOLDS_CASH) as (keyof typeof HOLDS_CASH)[]),
          ne(accounts.balance, 0),
        ),
      )
      .limit(1);
    const started = and(eq(cashClosings.cashierId, userId), isNull(cashClosings.closedAt));
    return { held: account, counting: await tx.$count(cashClosings, started) };
  });
  if (held) {
    throw new AppError(409, "holds_cash", HOLDS_CASH[held.kind as keyof typeof HOLDS_CASH]);
  }
  if (counting > 0) {
    throw new AppError(409, "counting_open", "بدأ عدّ نقد مندوب ولم ينهه. ينهيه أولاً");
  }
}
