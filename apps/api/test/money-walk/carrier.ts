/** شركة التوصيل: نعطيها، ونسجل ما قالته، ونسوّي حسابها */
import { randomUUID } from "node:crypto";
import { giveTo } from "../carrier.ts";
import { boxOf, NOTE, type Step } from "./parts.ts";

export const toCarrier: Step = async ({ w, carrierId, someParcel }) => {
  const parcel = await someParcel(
    `s.status = 'at_warehouse' and s.direction = 'forward' and s.current_branch_id = $1
       and s.cod_amount > 0`,
    [w.basra.id],
  );
  if (parcel) await giveTo(w, carrierId, parcel.number).catch(() => null);
  return null;
};

export const carrierNews: Step = async (walk) => {
  const { support, carrierId, roll, someParcel } = walk;
  const parcel = await someParcel(
    "s.status = 'out_for_delivery' and s.holder_type = 'carrier' and s.direction = 'forward'",
  );
  if (!parcel) return toCarrier(walk);
  const isDelivered = roll.chance(0.75);
  return {
    ...{ by: support, path: `carriers/${carrierId}/results` },
    body: {
      ...{ requestId: randomUUID(), number: parcel.number, postponedTo: null, note: NOTE },
      ...(isDelivered
        ? { meaning: "delivered", amount: roll.count(parcel.cash), reason: null }
        : { meaning: "failed", amount: null, reason: "refused" }),
    },
  };
};

export const settleCarrier: Step = async (walk) => {
  const { w, admins, treasurers, carrierId, one, roll } = walk;
  const disputed = await one<{ id: number }>(
    "select id from carrier_lines where is_disputed and settlement_id is null limit 1",
  );
  const by = roll.pick([...admins, ...treasurers, ...treasurers, ...treasurers]);
  if (disputed && roll.chance(0.7))
    return {
      ...{ by, path: `carrier-lines/${disputed.id}/decide` },
      body: { verdict: roll.pick(["ours", "theirs"]), note: NOTE },
    };
  const seen = await w.call(by.cookie, "GET", `/api/carriers/${carrierId}`);
  if (seen.statusCode !== 200) return null;
  const { money } = seen.json<{ money: { theyOwe: number; weOwe: number } | null }>();
  if (!money) return null;
  const net = money.theyOwe - money.weOwe;
  if (net === 0 && roll.chance(0.9)) return carrierNews(walk);
  return {
    ...{ by, path: `carriers/${carrierId}/settle` },
    body: { net, way: net > 0 ? "cash" : null, reference: null },
    moves: () => (net > 0 ? [[boxOf(by.branchId, by.id), net]] : []),
  };
};
