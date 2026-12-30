/** طلب المندوب: يطلبه التاجر أو من يسجل عنه، ويسنده الفرع، ويعود إلى الفرع إذا لم يتم */
import {
  formatDate,
  isoDayOf,
  type OwnPickupBody,
  PICKUP_PARTS,
  type PickupBody,
  type PickupMiss,
  type PickupTimeBody,
  pickupEnds,
  pickupTimes,
  pickupTimeText,
} from "@dahab/shared";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { courierLeaves, merchants, pickups, stores, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { holdersOf } from "../../lib/roles.ts";
import { inBranches, merchantsInScope } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { usualCourier } from "../merchants/places.service.ts";
import { courierAt } from "../shipments/operations.service.ts";
import { assertAt, worksAtAll } from "./own-places.ts";
import { findPlace, isAt, type MerchantPlace } from "./places.ts";

// التواريخ هنا نصوص ISO. للطلب المتأخر نتحقق من إجازة اليوم.
const serviceDayOf = (day: string | undefined, today: string) => (day && day > today ? day : today);
type PickupRow = typeof pickups.$inferSelect;
type Values = Partial<typeof pickups.$inferInsert>;

export class PickupsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** ما يلزم لاختيار الموعد والمندوب فقط، بلا تفاصيل يومه أو حمولته. */
  options(actor: Actor, branchId: number, day?: string) {
    if (actor.scope !== "branch" || actor.branchId !== branchId) throw notFound("الفرع");
    return this.#db.asActor(actor, async (tx) => {
      const place = await workplaceOf(tx, branchId);
      const serviceDay = serviceDayOf(day, place.today);
      const absent = tx
        .select({ id: courierLeaves.courierId })
        .from(courierLeaves)
        .where(and(lte(courierLeaves.from, serviceDay), gte(courierLeaves.to, serviceDay)));
      // يبقى المجاز في النتائج لعرض اسم المندوب المسند إليه سابقاً.
      const couriers = await tx
        .select({
          courierId: users.id,
          courierName: users.fullName,
          onLeave: sql<boolean>`${inArray(users.id, absent)}`,
        })
        .from(users)
        .where(and(eq(users.branchId, branchId), users.isActive, holdersOf("shipments.carry")))
        .orderBy(asc(users.fullName), asc(users.id));
      return { times: pickupTimes(new Date(), place), couriers };
    });
  }

  /** تاجر اتصل بنا بدل أن يفتح تطبيقه */
  askFor(actor: Actor, body: PickupBody, meta: RequestMeta): Promise<{ id: number }> {
    return this.#db.asActor(actor, async (tx) => {
      // قد يراه الموظف لأن له متجراً عنده، لكن مكان الاستلام المحدد نفسه يجب أن يكون في نطاقه.
      const [merchant] = await tx
        .select({ name: merchants.name, branchId: merchants.branchId })
        .from(merchants)
        .where(
          and(
            eq(merchants.id, body.merchantId),
            merchants.isActive,
            body.storeId === null ? inBranches(actor, merchants.branchId) : merchantsInScope(actor),
          ),
        );
      if (!merchant) throw invalidField("merchantId", "اختر تاجراً فعالاً من هذا الفرع");
      let branchId = merchant.branchId;
      if (body.storeId !== null) {
        const [store] = await tx
          .select({ branchId: stores.branchId })
          .from(stores)
          .where(
            and(
              eq(stores.id, body.storeId),
              eq(stores.merchantId, body.merchantId),
              stores.isActive,
              inBranches(actor, stores.branchId),
            ),
          );
        if (!store) throw invalidField("storeId", "اختر متجراً فعالاً في نطاق عملك");
        branchId = store.branchId;
      }
      const by = { askedBy: actor.id, askedByName: actor.fullName };
      const id = await add(tx, { ...body, branchId }, by);
      await writeAudit(tx, meta, {
        ...{ actor, branchId, action: "pickup.asked" },
        entity: { id, label: merchant.name },
      });
      return { id };
    });
  }

  askOwn(member: Member, body: OwnPickupBody, meta: RequestMeta): Promise<{ id: number }> {
    if (!member.isMerchantActive) throw forbidden("الحساب متوقف. تواصل معنا");
    return this.#db.asMember(member, async (tx) => {
      assertAt(member, body.storeId);
      const place = { merchantId: member.merchantId, storeId: body.storeId };
      const branchId = await branchOf(tx, place);
      const by = { askedByMember: member.id, askedByName: member.fullName };
      const id = await add(tx, { ...body, ...place, branchId }, by);
      await logOwn(tx, meta, member, "pickup.asked", { id, ...body });
      return { id };
    });
  }

  /** لمن لا يختار الموعد */
  nearestTime(member: Member, storeId: number | null): Promise<PickupTimeBody> {
    return this.#db.asMember(member, async (tx) => {
      assertAt(member, storeId);
      const branchId = await branchOf(tx, { merchantId: member.merchantId, storeId });
      const { calendar } = await elevated(tx, () => workplaceOf(tx, branchId));
      const [nearest] = pickupTimes(new Date(), { calendar });
      if (!nearest) throw invalidField("day", "لا موعد متاحاً الآن");
      return nearest;
    });
  }

  /** التاجر يغيّره قبل أن يخرج المندوب، والفرع في أي وقت */
  moveOwn(member: Member, id: number, time: PickupTimeBody, meta: RequestMeta): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      const row = await lockOwnPickup(tx, member, id);
      await save(tx, id, await rescheduled(tx, row, time));
      await logOwn(tx, meta, member, "pickup.moved", { id, ...time });
    });
  }

  cancelOwn(member: Member, id: number, meta: RequestMeta): Promise<void> {
    return this.#db.asMember(member, async (tx) => {
      const row = await lockOwnPickup(tx, member, id);
      await save(tx, id, { status: "cancelled", endedAt: new Date() });
      await logOwn(tx, meta, member, "pickup.cancelled", row);
    });
  }

  move(actor: Actor, id: number, time: PickupTimeBody): Promise<void> {
    return this.#change(actor, id, (tx, row) => rescheduled(tx, row, time));
  }

  assign(actor: Actor, id: number, courierId: string): Promise<void> {
    return this.#change(actor, id, async (tx, row) => {
      if (row.courierId === courierId) return null;
      const courier = await courierAt(tx, courierId, row.branchId);
      const today = isoDayOf(new Date());
      if (await onLeave(tx, courierId, serviceDayOf(row.day, today)))
        throw invalidField("courierId", "المندوب في إجازة يوم الاستلام. اختر غيره");
      return { status: "assigned", courierId, courierName: courier.fullName };
    });
  }

  cancel(actor: Actor, id: number): Promise<void> {
    return this.#change(actor, id, async () => ({ status: "cancelled", endedAt: new Date() }));
  }

  /** المندوب خرج إليه، فلا يغيّره التاجر من تطبيقه بعدها */
  setOut(courier: Actor, id: number): Promise<void> {
    return this.#change(courier, id, async (_tx, row) => {
      assertHis(row, courier);
      return { status: "on_way" };
    });
  }

  /** وصل ولم يستلم. يعود إلى الفرع ليسنده من جديد، والتاجر يعرف السبب */
  miss(courier: Actor, id: number, missed: PickupMiss): Promise<void> {
    return this.#change(courier, id, async (_tx, row) => {
      assertHis(row, courier);
      const freed = { status: "waiting", courierId: null, courierName: null } as const;
      return { ...freed, missed, missedAt: new Date() };
    });
  }

  #change(
    actor: Actor,
    id: number,
    valuesFor: (tx: Tx, row: PickupRow) => Promise<Values | null>,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const where = and(eq(pickups.id, id), inBranches(actor, pickups.branchId));
      const row = await lock(tx, where);
      const values = await valuesFor(tx, row);
      if (values) await save(tx, id, values);
    });
  }
}

function assertHis({ courierId }: PickupRow, { id }: Actor): void {
  if (courierId !== id) throw new AppError(409, "not_yours", "أُسند هذا الطلب إلى غيرك");
}

async function lock(tx: Tx, where: ReturnType<typeof and>): Promise<PickupRow> {
  const [row] = await elevated(tx, () => tx.select().from(pickups).where(where).for("update"));
  if (!row) throw notFound("طلب الاستلام");
  if (row.endedAt) throw new AppError(409, "pickup_ended", "انتهى هذا الطلب");
  return row;
}

async function lockOwnPickup(tx: Tx, member: Member, id: number): Promise<PickupRow> {
  if (!worksAtAll(member)) throw notFound("طلب الاستلام");
  const row = await lock(tx, and(eq(pickups.id, id), eq(pickups.merchantId, member.merchantId)));
  assertAt(member, row.storeId);
  if (row.status === "on_way") {
    throw new AppError(409, "on_way", "المندوب في طريقه إليك. لتغييره اتصل بنا");
  }
  return row;
}

const save = (tx: Tx, id: number, values: Values) =>
  elevated(tx, () => tx.update(pickups).set(values).where(eq(pickups.id, id)));

/** فرع المتجر، أو فرع التاجر إذا لا متاجر له */
async function branchOf(tx: Tx, where: MerchantPlace): Promise<number> {
  const place = await findPlace(tx, where);
  if (!place?.isActive) throw invalidField("storeId", "اختر متجراً يعمل");
  return place.branchId;
}

/** المواعيد التي نعرضها وحدها. موعد غيرها مضى، أو في عطلة الفرع */
async function timeValues(tx: Tx, branchId: number, { day, part }: PickupTimeBody) {
  const place = await elevated(tx, () => workplaceOf(tx, branchId));
  const office = { calendar: place.calendar, hours: place.rules };
  const isOffered = pickupTimes(new Date(), office).some(
    (time) => time.day === day && time.part === part,
  );
  if (!isOffered) throw invalidField("day", "مضى هذا الموعد. اختر غيره");
  return { day, part, dueAt: pickupEnds({ day, part }, office) };
}

async function onLeave(tx: Tx, courierId: string, day: string) {
  const [leave] = await tx
    .select({ id: courierLeaves.id })
    .from(courierLeaves)
    .where(
      and(
        eq(courierLeaves.courierId, courierId),
        lte(courierLeaves.from, day),
        gte(courierLeaves.to, day),
      ),
    )
    .limit(1);
  return !!leave;
}

async function rescheduled(tx: Tx, row: PickupRow, time: PickupTimeBody) {
  const values = await timeValues(tx, row.branchId, time);
  const courierId = row.courierId;
  if (courierId && (await elevated(tx, () => onLeave(tx, courierId, time.day)))) {
    throw invalidField(
      "day",
      "المندوب غير متاح في هذا اليوم. اختر موعداً آخر أو تواصل مع الفرع لتغيير المندوب",
    );
  }
  return values;
}

type NewPickup = OwnPickupBody & { merchantId: number; branchId: number };
type By = Pick<Values, "askedBy" | "askedByMember"> & { askedByName: string };
async function add(
  tx: Tx,
  { requestId, merchantId, storeId, branchId, note, day, part }: NewPickup,
  by: By,
): Promise<number> {
  const place = { merchantId, storeId };
  const [before] = await elevated(tx, () =>
    tx
      .select({ id: pickups.id })
      .from(pickups)
      .where(and(eq(pickups.requestId, requestId), isAt(pickups, place))),
  );
  if (before) return before.id;
  const time = await timeValues(tx, branchId, { day, part });
  const usual = await usualCourier(tx, { ...place, branchId });
  const courier =
    usual && !(await elevated(tx, () => onLeave(tx, usual.id, day))) ? usual : undefined;
  const [created] = await elevated(tx, () =>
    tx
      .insert(pickups)
      .values({
        ...{ ...place, branchId, requestId, note, ...time, ...by },
        ...(courier && {
          ...{ status: "assigned", courierId: courier.id, courierName: courier.fullName },
        }),
      })
      .onConflictDoNothing()
      .returning({ id: pickups.id }),
  );
  if (created) return created.id;
  const [open] = await elevated(tx, () =>
    tx
      .select({ day: pickups.day, part: pickups.part })
      .from(pickups)
      .where(and(isAt(pickups, place), isNull(pickups.endedAt))),
  );
  const when = open && pickupTimeText(open, day);
  throw new AppError(409, "already_asked", `هناك طلب مفتوح لهذا المكان${when ? `: ${when}` : ""}`);
}

const logOwn = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action: "pickup.asked" | "pickup.moved" | "pickup.cancelled",
  { id, day, part }: PickupTimeBody & { id: number },
) =>
  writeAudit(tx, meta, {
    ...{ actor: null, member, action },
    ...{ merchantId: member.merchantId, branchId: member.branchId },
    entity: { id, label: `${formatDate(day)} ${PICKUP_PARTS[part]}` },
  });
