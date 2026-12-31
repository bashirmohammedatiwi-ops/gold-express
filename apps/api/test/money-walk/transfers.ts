/** نقد ينتقل بين صندوقين: توريد، وتمويل، وتسليم لزميل */
import { notesOf, type TransferDetail } from "@dahab/shared";
import { STEP } from "./dice.ts";
import { boxOf, NOTE, roadOf, type Step, type TransferRow } from "./parts.ts";

export const newTransfer: Step = async ({
  w,
  cashiers,
  managers,
  admins,
  treasurers,
  roll,
  fromBox,
}) => {
  if (roll.chance(0.3)) {
    const [by, to] = [roll.pick([...cashiers, ...managers]), roll.pick(cashiers)];
    return {
      ...{ by, path: "cash-handovers" },
      body: { receiverId: to.id, notes: notesOf(roll.count(await fromBox(by))) },
    };
  }
  const by = roll.pick([...admins, ...treasurers, ...managers]);
  return {
    ...{ by, path: "cash-transfers" },
    body: roll.chance(0.6)
      ? { kind: "remit", branchId: w.basra.id }
      : { kind: "fund", branchId: w.basra.id, amount: STEP + roll.money(200_000) },
  };
};

export const stepTransfer: Step = async (walk) => {
  const {
    w,
    cashiers,
    managers,
    couriers,
    everyone,
    moneyPeople,
    one,
    all,
    roll,
    fromBox,
    openBy,
  } = walk;
  const open = await one<TransferRow>(
    `select id, kind, status, sender_id as sender, receiver_id as receiver, required::int as required,
       sent::int as sent, (sums->>'own')::int as own,
       (select total::int from cash_counts c where c.transfer_id = t.id order by c.id desc limit 1) as counted
     from cash_transfers t where status in ('approved', 'counted', 'sent')
     order by md5(id::text || $1::text) limit 1`,
    [roll.below(1_000_000)],
  );
  if (!open) return newTransfer(walk);
  const witnesses = await all<{ id: string }>(
    "select user_id as id from cash_transfer_witnesses where transfer_id = $1 and confirmed_at is null",
    [open.id],
  );
  const near = everyone.filter(({ id }) => witnesses.some((one) => one.id === id));
  const found = await openBy<TransferDetail>(
    near.length > 0 ? near : moneyPeople,
    `cash-transfers/${open.id}`,
    ({ actions }) => actions.filter((name) => name !== "cancel").length,
  );
  if (!found) return null;
  const { by, file } = found;
  const { actions, carriers, candidates } = file;
  const isForbidden = actions.length === 0 || roll.chance(0.08);
  const all_ = ["count", "pack", "witness", "send", "receive", "accept", "cancel"];
  const others = all_.filter((name) => !(actions as string[]).includes(name));
  const usual = actions.filter((name) => name !== "cancel");
  const name = isForbidden
    ? roll.pick(others)
    : roll.pick(usual.length > 0 && roll.chance(0.9) ? usual : actions);
  const required = open.kind === "fund" ? (open.required ?? 0) : await fromBox(by);
  const people = candidates.length > 1 ? candidates : [...cashiers, ...managers];
  const first = roll.below(people.length);
  const bodies: Record<string, object> = {
    count: { notes: notesOf(roll.count(required)) },
    pack: {
      ...{
        seal: `S-${open.id}-${roll.below(9)}`,
        carrierId: carriers[0]?.id ?? couriers[0]?.id,
      },
      witnessIds: [people[first]?.id, people[(first + 1) % people.length]?.id],
    },
    receive: { notes: notesOf(roll.count(open.sent ?? 0)) },
    accept: { note: NOTE },
    cancel: { note: NOTE },
  };
  const place = { remit: null, fund: w.basra.id, handover: w.basra.id }[open.kind];
  return {
    ...{
      by,
      isForbidden,
      path: `cash-transfers/${open.id}/${name === "pack" ? "parcel" : name}`,
    },
    body: bodies[name] ?? {},
    moves: async () => {
      const { counted, required: due, own } = open;
      if (name === "send" && counted !== null && due !== null && own !== null) {
        // عدّ أقل من المطلوب: الباقي ليس في صندوقه. وعدّ أكثر مما فيه: كان فيه أكثر
        const left = counted < due ? own - due : Math.max(0, own - counted);
        return [
          [boxOf(open.kind === "fund" ? null : w.basra.id, by.id), left - own],
          [roadOf(by.id), counted],
        ];
      }
      if (name !== "receive" && name !== "accept") return [];
      const now = await one<{ status: string; received: number; receiver: string }>(
        "select status, received::int as received, receiver_id as receiver from cash_transfers where id = $1",
        [open.id],
      );
      if (now?.status !== "received") return [];
      return [
        [boxOf(place, now.receiver), now.received],
        [roadOf(open.sender), -(open.sent ?? 0)],
      ];
    },
  };
};
