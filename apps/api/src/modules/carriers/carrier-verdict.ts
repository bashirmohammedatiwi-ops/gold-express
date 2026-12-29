/** حسم مبلغ مختلف عليه مع الشركة: برقمنا يبقى ما عليها، وبرقمها يتغير والفرق علينا أو أمانة للزبون */
import type { Tx } from "../../db/client.ts";
import type { Actor } from "../../lib/actor.ts";
import { openCashCase } from "../cases/cash-cases.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import type { CarrierRecord } from "./carrier-file.ts";
import { type LineRow, postCarrier, saveLine } from "./carrier-money.ts";

interface About {
  row: ShipmentRow;
  line: LineRow;
  carrier: CarrierRecord;
}
interface Verdict {
  /** كم قالت إنها قبضت */
  said: number;
  isTheirs: boolean;
  note: string;
}
export async function judgeLine(
  tx: Tx,
  actor: Actor,
  { row, line, carrier }: About,
  { said, isTheirs, note }: Verdict,
): Promise<void> {
  const more = said - line.cash;
  await saveLine(tx, line.id, {
    ...{ saidCash: said, isDisputed: false },
    ...{ decidedBy: actor.id, decidedByName: actor.fullName },
    ...(isTheirs && { cash: said, amount: line.amount + more }),
  });
  if (!isTheirs) return;
  await postCarrier(
    tx,
    row,
    {
      ...{ kind: "carrier_difference", carrierId: carrier.merchantId, change: more },
      ...{ at: new Date(), actor },
    },
    more > 0
      ? { account: "customer_deposit", change: more }
      : { account: "difference_expense", change: -more },
    note,
  );
  if (more < 0) return;
  // الزيادة ليست لنا ولا للتاجر حتى تُعرف: لها قضية كأي فائض
  await openCashCase(tx, {
    ...{ subject: { shipmentId: row.id }, branchId: row.currentBranchId, difference: more },
    ...{ holder: { id: null, name: carrier.name }, actor, note },
  });
}
