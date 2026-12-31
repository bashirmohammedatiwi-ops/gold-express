/** نقد المندوب: يعدّه محاسب، ويجيب هو عن الفرق، أو يشهد عليه المدير */
import { notesOf } from "@dahab/shared";
import { boxOf, type Employee, type Moves, NOTE, pocketOf, type Step, type Try } from "./parts.ts";
import { endDay } from "./shipments.ts";
import type { Walk } from "./walk.ts";

/** إقفال انتهى الآن: ما عُدّ دخل صندوق من عدّه، ولم يبقَ على المندوب شيء */
export const closings = async ({ w, all, closed, counting }: Walk): Promise<Moves> => {
  const ended = await all<{ id: number; courier: string; cashier: string; counted: number }>(
    `select id, courier_id as courier, cashier_id as cashier, counted::int as counted
     from cash_closings where closed_at is not null and id <> all($1)`,
    [[...closed]],
  );
  return ended.flatMap(({ id, courier, cashier, counted }): Moves => {
    closed.add(id);
    const taken = counting.get(id) ?? 0;
    return [
      [boxOf(w.basra.id, cashier), counted],
      [pocketOf(courier), -taken],
    ];
  });
};

/** أول عدّ: ما معه الآن هو ما يُعدّ. وما يسلّمه بعده يبقى معه للعدّ القادم */
export const counted = async (walk: Walk): Promise<Moves> => {
  const { all, cash, counting, doorFees } = walk;
  const begun = await all<{ id: number; courier: string }>(
    "select id, courier_id as courier from cash_closings where id <> all($1)",
    [[...counting.keys()]],
  );
  for (const { id, courier } of begun) {
    counting.set(id, cash.get(pocketOf(courier)) ?? 0);
    for (const [parcel, paid] of doorFees) if (paid.courier === courier) doorFees.delete(parcel);
  }
  return closings(walk);
};

export const inPocket = async ({ one, cash }: Walk, courier: Employee) => {
  const kept = await one<{ amount: number }>(
    "select -balance::int as amount from accounts where kind = 'courier_commission' and user_id = $1",
    [courier.id],
  );
  const held = cash.get(pocketOf(courier.id)) ?? 0;
  return held - Math.max(0, Math.min(held, kept?.amount ?? 0));
};

export const countCourier: Step = async (walk) => {
  const { cashiers, managers, supervisor, couriers, one, roll, cash } = walk;
  const courier = roll.pick(couriers);
  const open = await one<{ id: number; cashier: string }>(
    `select id, cashier_id as cashier from cash_closings where courier_id = $1 and closed_at is null`,
    [courier.id],
  );
  if (!open && !cash.get(pocketOf(courier.id)) && roll.chance(0.9)) return null;
  if (!open && roll.chance(0.7)) await endDay(walk, courier);
  const notes = notesOf(roll.count(await inPocket(walk, courier)));
  if (!open)
    return {
      ...{
        by: roll.pick(cashiers),
        path: `couriers/${courier.id}/cash-counts`,
        body: { notes },
      },
      moves: () => counted(walk),
    };
  const path = `cash-closings/${open.id}`;
  const cashier = cashiers.find(({ id }) => id === open.cashier) ?? roll.pick(cashiers);
  return roll.pick<Try>([
    { by: cashier, path: `${path}/counts`, body: { notes }, moves: () => closings(walk) },
    {
      ...{ by: courier, path: `${path}/answer`, moves: () => closings(walk) },
      body: { answer: roll.pick(["agreed", "agreed", "recount"]) },
    },
    {
      ...{ by: roll.pick([...managers, supervisor]), path: `${path}/witness` },
      ...{ body: { note: NOTE }, moves: () => closings(walk) },
    },
  ]);
};
