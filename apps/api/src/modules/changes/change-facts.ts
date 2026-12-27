/** حال الشحنة كما تحتاجه قواعد التغيير، وقيمها الآن */
import {
  addDays,
  type CaseKind,
  type ChangeFacts,
  type ChangeKind,
  postponeUntil,
  shipmentValue,
  visitsProven,
} from "@dahab/shared";
import { and, eq, gte, isNull, notInArray, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases, followUpCalls, shipmentChanges } from "../../db/schema/index.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";

export interface Situation {
  facts: ChangeFacts;
  /** أول موعد يُقبل. آخره في facts */
  dateFrom: string;
}

/** ما لا يُعرف قبل أن يُطلب التغيير */
type Asked = Partial<Pick<ChangeFacts, "isOwnerConfirmed" | "isElsewhere">>;

export async function situationOf(
  tx: Tx,
  row: ShipmentRow,
  { isOwnerConfirmed = false, isElsewhere = false }: Asked = {},
): Promise<Situation> {
  const place = await workplaceOf(tx, row.currentBranchId);
  const { today, rules } = place;
  const isPromised = row.postponedTo !== null && row.postponedTo >= today;
  return {
    dateFrom: row.status === "out_for_delivery" && row.attemptFailedAt ? addDays(today, 1) : today,
    facts: {
      isOwnerConfirmed,
      isElsewhere,
      status: row.status,
      direction: row.direction,
      returnDecided: row.returnDecidedAt !== null,
      hasOpenCase: await hasOpenCase(tx, row.id),
      wentOut: row.wentOutAt !== null,
      codAmount: row.codAmount,
      value: shipmentValue(row),
      dateUntil: postponeUntil(row, place),
      isCustomersDate: isPromised && !(await isMerchantsDate(tx, row)),
      visitsOver: visitsProven(row, rules),
      changesToday: await changesSince(tx, row.id, new Date(`${today}T00:00:00+03:00`)),
    },
  };
}

/** قد تكون القضية لفرع آخر أو خاصة، فلا يراها من يطلب التغيير */
export const hasOpenCase = async (
  tx: Tx,
  shipmentId: number,
  { except = [] }: { except?: CaseKind[] } = {},
): Promise<boolean> =>
  (await elevated(tx, () =>
    tx.$count(
      cases,
      and(eq(cases.shipmentId, shipmentId), isNull(cases.closedAt), notInArray(cases.kind, except)),
    ),
  )) > 0;

const changesSince = (tx: Tx, shipmentId: number, from: Date): Promise<number> =>
  elevated(tx, () =>
    tx.$count(
      shipmentChanges,
      and(eq(shipmentChanges.shipmentId, shipmentId), gte(shipmentChanges.askedAt, from)),
    ),
  );

/** قاله التاجر في اتصال أو تغيير. غير ذلك قاله الزبون للمندوب أو للمتابعة */
async function isMerchantsDate(tx: Tx, { id, postponedTo }: ShipmentRow): Promise<boolean> {
  const { rows } = await elevated(tx, () =>
    tx.execute<{ is_merchants: boolean }>(sql`select
      exists (select 1 from ${followUpCalls} where ${followUpCalls.shipmentId} = ${id}
        and ${followUpCalls.party} = 'merchant' and ${followUpCalls.date} = ${postponedTo})
      or exists (select 1 from ${shipmentChanges} where ${shipmentChanges.shipmentId} = ${id}
        and ${shipmentChanges.kind} = 'date' and ${shipmentChanges.asker} = 'merchant'
        and ${shipmentChanges.after} = ${postponedTo}) as is_merchants`),
  );
  return rows[0]?.is_merchants ?? false;
}

export function currentValue(kind: ChangeKind, row: ShipmentRow): string | null {
  switch (kind) {
    case "date":
      return row.postponedTo;
    case "address":
      return row.address;
    case "phone":
      return row.recipientPhone;
    case "phone2":
      return row.recipientPhone2;
    case "note":
      return row.notes;
    case "amount":
      return String(row.codAmount);
    case "cancel":
      return null;
  }
}
