/** الشحنات: تخرج مع المندوب، وتُسلَّم أو ترجع، ويُصحح تسليمها أو تضيع */
import { randomUUID } from "node:crypto";
import type { TakeBackOffer } from "@dahab/shared";
import { inDays } from "../branch-work.ts";
import {
  type Employee,
  type Moves,
  NOTE,
  type Parcel,
  pocketOf,
  type Request,
  type Step,
} from "./parts.ts";
import type { Walk } from "./walk.ts";

const COD = [0, 3000, 5000, 5250, 25_000, 50_000, 50_000, 75_500, 120_000, 260_000];

export const dropFee = ({ doorFees }: Walk, parcel: Parcel): Moves => {
  const paid = doorFees.get(parcel.id);
  doorFees.delete(parcel.id);
  return paid ? [[pocketOf(paid.courier), -paid.fee]] : [];
};

export const newParcels: Step = async ({ w, najafStore, shops, roll }) => {
  const shop = roll.pick(shops);
  const amounts = Array.from({ length: roll.pick([1, 1, 1, 2, 3]) }, () => roll.pick(COD));
  const [first = 0, ...more] = amounts;
  return {
    by: najafStore,
    path: "shipments",
    body: {
      ...{ requestId: randomUUID(), merchantId: shop.id, storeId: shop.storeId },
      ...{ reference: null, recipientName: "أم حسين", recipientPhone: "07701234567" },
      ...{ recipientPhone2: null, governorate: "basra", areaId: w.areas.ashar },
      ...{ address: "قرب الجسر", codAmount: first, pieces: 3, description: null },
      ...{ declaredValue: roll.pick([null, 40_000]), notes: null, allowOpen: false },
      moreParcels: more.map((codAmount) => ({
        ...{ codAmount, declaredValue: null, pieces: 2, description: null },
      })),
    },
    // كأنها وصلت المخزن، بلا إعادة رحلتها
    moves: async () => {
      await w.owner.query(
        `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
         where status = 'new'`,
        [w.basra.id],
      );
      return [];
    },
  };
};

export const goOut: Step = async ({ w, couriers, roll, parcels }) => {
  const courier = roll.pick(couriers);
  const ready = await parcels(
    "s.status = 'at_warehouse' and s.direction = 'forward' and s.current_branch_id = $1",
    [w.basra.id],
  );
  const session = await w.call(w.cookies.store, "POST", "/api/scan-sessions", {
    ...{ kind: "go_out", branchId: w.basra.id, courierId: courier.id },
  });
  if (session.statusCode >= 300) return null;
  const { id } = session.json<{ id: number }>();
  for (const { number } of ready.slice(0, 1 + roll.below(8)))
    await w.call(w.cookies.store, "POST", `/api/scan-sessions/${id}/scans`, {
      ...{ requestId: randomUUID(), code: number },
    });
  return null;
};

const withCourier = "s.status = 'out_for_delivery' and s.holder_user_id = any($1)";

const operation = (by: Employee, { number }: Parcel, name: string, over: object = {}): Request => ({
  by,
  path: `shipments/${number}/operations`,
  body: { requestId: randomUUID(), operation: name, ...over },
});

export const deliver: Step = async (walk) => {
  const { w, courierIds, courierOf, roll, someParcel } = walk;
  const parcel = await someParcel(`${withCourier} and s.direction = 'forward'`, [courierIds]);
  if (!parcel) return null;
  await w.proveDoor(parcel.number);
  return {
    ...operation(courierOf(parcel.holder), parcel, "deliver"),
    moves: async () => {
      // كما يثبته الهاتف بالموقع والصورة، فيُدفع «عند التسليم»
      if (roll.chance(0.8))
        await w.owner.query(
          "update merchant_dues set is_proven = true where shipment_id = $1 and kind = 'delivery'",
          [parcel.id],
        );
      return [...dropFee(walk, parcel), [pocketOf(parcel.holder), parcel.cash]];
    },
  };
};

export const fail: Step = async (walk) => {
  const { courierIds, courierOf, roll, doorFees, someParcel } = walk;
  const parcel = await someParcel(`${withCourier} and s.direction = 'forward'`, [courierIds]);
  if (!parcel) return null;
  const by = courierOf(parcel.holder);
  if (roll.chance(0.3))
    return {
      ...operation(by, parcel, "postpone", { postponedTo: inDays(1) }),
      moves: () => dropFee(walk, parcel),
    };
  const feePaid = roll.chance(0.6);
  return {
    ...operation(by, parcel, "fail_attempt", { reason: "refused", feePaid }),
    moves: () => {
      const undone = dropFee(walk, parcel);
      if (!feePaid) return undone;
      doorFees.set(parcel.id, { courier: parcel.holder, fee: parcel.fee });
      return [...undone, [pocketOf(parcel.holder), parcel.fee]];
    },
  };
};

/** اتفق التاجر على مبلغ آخر: قسم منها يرجع، أو بُدّلت قطعة */
export const agree: Step = async ({ courierIds, shops, one, courierOf, roll, someParcel }) => {
  const waiting = await one<{ id: number; shop: number }>(
    `select a.id, s.merchant_id as shop from amount_requests a join shipments s on s.id = a.shipment_id
     where a.status = 'waiting' limit 1`,
  );
  if (waiting) {
    const shop = shops.find(({ id }) => id === waiting.shop);
    await shop?.owner.call("POST", `amounts/${waiting.id}/answer`, {
      answer: roll.pick(["approve", "approve", "reject"]),
    });
    return null;
  }
  const parcel = await someParcel(
    `${withCourier} and s.direction = 'forward' and s.cod_amount > 0`,
    [courierIds],
  );
  if (!parcel) return null;
  return {
    by: courierOf(parcel.holder),
    path: `shipments/${parcel.number}/amounts`,
    body: {
      ...{ requestId: randomUUID(), amount: roll.money(parcel.cash), note: null },
      back: { kind: roll.pick(["partial", "swap"]), pieces: 1, what: "قميص أزرق" },
    },
  };
};

export const undo: Step = async ({
  managers,
  supervisor,
  admins,
  region,
  one,
  roll,
  someParcel,
}) => {
  const parcel = await someParcel("s.status in ('delivered', 'partially_delivered')");
  if (!parcel) return null;
  const last = await one<{ id: string }>("select coalesce(max(id), 0) as id from cases");
  return {
    ...operation(
      roll.pick([...managers, region, ...admins, supervisor]),
      parcel,
      roll.pick(["correct_delivery", "correct_delivery", "cancel_delivery"]),
      { note: NOTE },
    ),
    // إذا كان نقدها قد عُدّ يبقى مكانه أمانة، وتُفتح له قضية. وإلا لم يقبضه المندوب أصلاً
    moves: async () => {
      const deposit = await one(
        "select id from cases where id > $1 and shipment_id = $2 and kind = 'cash_surplus'",
        [last?.id, parcel.id],
      );
      const due = await one<{ courier: string | null }>(
        `select courier_id as courier from merchant_dues where shipment_id = $1 and kind = 'delivery'
         order by id desc limit 1`,
        [parcel.id],
      );
      return deposit || !due?.courier ? [] : [[pocketOf(due.courier), -parcel.cash]];
    },
  };
};

export const takeBack: Step = async ({ w, managers, region, one, roll, someParcel }) => {
  const parcel = await someParcel("s.status = 'delivered' and s.pieces > 1");
  if (!parcel) return null;
  const by = roll.pick([...managers, region]);
  const url = `shipments/${parcel.number}/take-back`;
  const offered = await w.call(by.cookie, "GET", `/api/${url}`);
  if (offered.statusCode !== 200) return null;
  const offer = offered.json<TakeBackOffer>();
  const refund = roll.money(parcel.cash);
  return {
    ...{ by, path: url },
    body: {
      ...{ requestId: randomUUID(), pieces: 1, what: "فستان أحمر", refund },
      ...{ by: offer.by, note: NOTE },
    },
    moves: async () => {
      if (offer.by !== "courier") return [];
      const due = await one<{ courier: string }>(
        `select courier_id as courier from merchant_dues where shipment_id = $1 and kind = 'delivery'
         order by id desc limit 1`,
        [parcel.id],
      );
      return [[pocketOf(due?.courier ?? null), -refund]];
    },
  };
};

/** يعيد إلى المخزن ما لم يُسلَّم، ثم يُقفل يومه */
export const closeDay: Step = async (walk) => {
  const { couriers, roll } = walk;
  await endDay(walk, roll.pick(couriers));
  return null;
};

export const endDay = async ({ w, parcels }: Walk, courier: Employee) => {
  const his = await parcels(withCourier, [[courier.id]]);
  const session = await w.call(w.cookies.store, "POST", "/api/scan-sessions", {
    ...{ kind: "back", branchId: w.basra.id, courierId: courier.id },
  });
  if (session.statusCode < 300) {
    const { id } = session.json<{ id: number }>();
    for (const { number } of his)
      await w.call(w.cookies.store, "POST", `/api/scan-sessions/${id}/scans`, {
        ...{ requestId: randomUUID(), code: number },
      });
  }
  await w.closeDay(courier);
};

export const returned: Step = async ({ w, najafStore, shops, someParcel }) => {
  const parcel = await someParcel("s.status = 'at_warehouse' and s.direction = 'return'");
  if (!parcel) return null;
  await w.owner.query("update shipments set current_branch_id = $1 where id = $2", [
    w.najaf.id,
    parcel.id,
  ]);
  const shop = shops.find(({ id }) => id === parcel.shop);
  const opened = await w.call(najafStore.cookie, "POST", "/api/handovers", {
    ...{ merchantId: parcel.shop, storeId: shop?.storeId ?? null },
  });
  if (opened.statusCode >= 300) return null;
  const { id } = opened.json<{ id: number }>();
  await w.call(najafStore.cookie, "POST", `/api/handovers/${id}/items`, {
    code: parcel.number,
  });
  await w.call(najafStore.cookie, "POST", `/api/handovers/${id}/send`);
  await shop?.owner.call("POST", `handovers/${id}/answer`, {
    ...{ agrees: true, count: 1, flaws: [] },
  });
  return null;
};

export const lose: Step = async ({ w, managers, region, roll, someParcel }) => {
  const parcel = await someParcel(
    "s.status in ('at_warehouse', 'out_for_delivery') and s.current_branch_id = $1",
    [w.basra.id],
  );
  return (
    parcel && operation(roll.pick([...managers, region]), parcel, "declare_lost", { note: NOTE })
  );
};
