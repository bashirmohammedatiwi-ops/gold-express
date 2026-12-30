/**
 * المندوب الرئيسي ومن تحته. شحنة كل واحد بعهدته هو، ويومه يومه، وما يقبضه ويستحقه على الرئيسي:
 * هو من يقف أمام المحاسب، فيُعدّ نقد الجميع مرة واحدة.
 */
import type { mainCourierBody } from "@dahab/shared";
import { aliasedTable, and, asc, eq, isNull, notExists, or, type SQL, sum } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { cases, courierDays, courierSetups, merchantDues, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { courierAt } from "../shipments/operations.service.ts";
import { courierInScope } from "./couriers.service.ts";
import { holdCourier } from "./duty.ts";

const mainUser = aliasedTable(users, "main_user");

/** من يعمل تحته. null يعمل وحده */
export async function mainOf(tx: Tx, courierId: string) {
  const [main] = await elevated(tx, () =>
    tx
      .select({ id: mainUser.id, name: mainUser.fullName, phone: mainUser.phone })
      .from(courierSetups)
      .innerJoin(mainUser, eq(mainUser.id, courierSetups.mainCourierId))
      .where(eq(courierSetups.courierId, courierId)),
  );
  return main ?? null;
}

/** على من يُكتب ما يقبضه هذا المندوب وما يستحقه من الآن: مندوبه الرئيسي، أو هو نفسه */
export const whoOwes = async (tx: Tx, courierId: string): Promise<string> =>
  (await mainOf(tx, courierId))?.id ?? courierId;

/** قبضه بيده، ولو كان نقده على مندوبه الرئيسي */
export const takenBy = (courierId: string) =>
  or(
    eq(merchantDues.collectedBy, courierId),
    and(eq(merchantDues.courierId, courierId), isNull(merchantDues.collectedBy)),
  );

/** ما قبضه بيده ولم يُعدّ، وهو على الرئيسي الذي كان فوقه يومها */
export const takenFor = (tx: Tx, courierId: string, mainId?: string): Promise<number> =>
  elevated(tx, async () => {
    const { cash } = onlyRow(
      await tx
        .select({ cash: sum(merchantDues.cash).mapWith(Number) })
        .from(merchantDues)
        .where(
          and(
            eq(merchantDues.collectedBy, courierId),
            mainId === undefined ? undefined : eq(merchantDues.courierId, mainId),
            isNull(merchantDues.cashAt),
            isNull(merchantDues.voidAt),
          ),
        ),
    );
    return cash ?? 0;
  });

export const teamOf = (tx: Tx, mainId: string) =>
  elevated(tx, () =>
    tx
      .select({ id: users.id, fullName: users.fullName, phone: users.phone })
      .from(courierSetups)
      .innerJoin(users, eq(users.id, courierSetups.courierId))
      .where(eq(courierSetups.mainCourierId, mainId))
      .orderBy(asc(users.fullName)),
  );

export interface StillOut {
  mainId: string | null;
  courierId: string;
  courierName: string;
}
/** من تحته ولم ينتهِ يومه، فنقده لم يصل الرئيسي بعد. من سُجل انقطاعه لا يُنتظر */
export const teamStillOut = (tx: Tx, where: SQL | undefined): Promise<StillOut[]> =>
  tx
    .select({
      mainId: courierSetups.mainCourierId,
      courierId: users.id,
      courierName: users.fullName,
    })
    .from(courierSetups)
    .innerJoin(users, eq(users.id, courierSetups.courierId))
    .innerJoin(courierDays, and(eq(courierDays.courierId, users.id), isNull(courierDays.closedAt)))
    .where(
      and(
        where,
        notExists(
          tx
            .select({ id: cases.id })
            .from(cases)
            .where(
              and(
                eq(cases.kind, "courier_absent"),
                eq(cases.heldById, users.id),
                isNull(cases.closedAt),
              ),
            ),
        ),
      ),
    )
    .orderBy(asc(users.fullName));

/** قبل أن يُنقل إلى فرع آخر أو عمل آخر: من تحته يبقى بلا أحد، ومن فوقه يبقى نقده عليه */
export async function assertWorksAlone(tx: Tx, courierId: string): Promise<void> {
  const main = await mainOf(tx, courierId);
  if (main) {
    throw new AppError(409, "under_courier", `يعمل تحت ${main.name}. افصله عنه أولاً`);
  }
  const [first] = await teamOf(tx, courierId);
  if (first) {
    throw new AppError(409, "has_team", `يعمل تحته ${first.fullName}. افصله عنه أولاً`);
  }
}

/** يسري من التسليم القادم. ما قبضه قبله يبقى على من كان عليه */
export const setMainCourier = (
  db: Db,
  actor: Actor,
  courierId: string,
  { mainCourierId }: z.output<typeof mainCourierBody>,
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    // بترتيب واحد: طلبان متعاكسان لا ينتظر أحدهما الآخر، ولا يصير كل منهما تحت الآخر
    for (const id of [courierId, mainCourierId ?? courierId].sort()) await holdCourier(tx, id);
    const courier = await courierInScope(tx, actor, courierId);
    const before = await mainOf(tx, courierId);
    if ((before?.id ?? null) === mainCourierId) return;
    const main = mainCourierId && (await mainFor(tx, courier, mainCourierId));
    await tx
      .insert(courierSetups)
      .values({ courierId, mainCourierId })
      .onConflictDoUpdate({ target: courierSetups.courierId, set: { mainCourierId } });
    await writeAudit(tx, meta, {
      actor,
      action: "courier.main_changed",
      entity: { id: courierId, label: courier.fullName },
      branchId: courier.branchId,
      before: { mainCourier: before?.name ?? null },
      after: { mainCourier: main ? main.fullName : null },
    });
  });

/** مستوى واحد فقط، فلا يُسأل أبداً عن نقد أحد عند ثالث */
async function mainFor(
  tx: Tx,
  courier: { id: string; fullName: string; branchId: number },
  id: string,
) {
  const refuse = (message: string) => invalidField("mainCourierId", message);
  if (id === courier.id) throw refuse("اختر مندوباً غيره");
  const main = await courierAt(tx, id, courier.branchId, "mainCourierId");
  const above = await mainOf(tx, id);
  if (above) throw refuse(`${main.fullName} نفسه يعمل تحت ${above.name}`);
  const [first] = await teamOf(tx, courier.id);
  if (first) throw refuse(`${courier.fullName} يعمل تحته ${first.fullName}، فلا يكون تحت غيره`);
  return main;
}
