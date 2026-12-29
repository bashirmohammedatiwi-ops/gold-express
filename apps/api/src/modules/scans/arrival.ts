/** وصول رحلة: ما ليس منها تنبيه يقول أين هو، وما وصل في رحلة أخرى إلى هذا الفرع سؤال */
import { eq, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { trips } from "../../db/schema/index.ts";
import { branchNameOf } from "../../lib/scope.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { refuse } from "./find-parcel.ts";
import type { SessionRow } from "./session.ts";

/** ما يُستلم من رحلة أخرى يُحسب عليها هي، فلا يزيد عدد هذه الرحلة */
export interface Received {
  count: number;
  message?: string;
}

/** بصلاحية النظام: قد تكون بين فرعين غير هذا، ومن أمامه الطرد يحتاج رقمها ووجهتها وحدهما */
const tripOf = (tx: Tx, id: number) =>
  elevated(tx, async () =>
    onlyRow(
      await tx
        .select({
          id: trips.id,
          toBranchId: trips.toBranchId,
          fromBranchName: branchNameOf(trips.fromBranchId),
          toBranchName: branchNameOf(trips.toBranchId),
          driverName: trips.driverName,
        })
        .from(trips)
        .where(eq(trips.id, id)),
    ),
  );

/**
 * الرحلة التي فيها ما مُسح هي هذه، أو أخرى إلى الفرع نفسه وافق من يمسح أن يستلمه منها.
 * agreedId ما سُئل عنه بالضبط: لو تغيرت رحلته بعد السؤال يُسأل من جديد.
 */
export async function receivedFrom(
  tx: Tx,
  session: SessionRow,
  tripId: number,
  agreedId: number | undefined,
): Promise<Received> {
  if (tripId === session.tripId) return { count: 1 };
  const { toBranchId, toBranchName, ...other } = await tripOf(tx, tripId);
  if (toBranchId !== session.branchId) {
    throw refuse(
      "not_on_trip",
      `من رحلة ${tripId} إلى ${toBranchName}، ووصلت هنا بالخطأ. ضعها جانباً وأخبر ${other.fromBranchName}`,
    );
  }
  const from = `رحلة ${tripId} من ${other.fromBranchName}`;
  if (agreedId === tripId) return { count: 0, message: `استُلمت من ${from}` };
  const question = refuse("other_trip", `ليست من هذه الرحلة، بل من ${from}`);
  question.otherTrip = other;
  throw question;
}

/** ليست في أي رحلة: لم تُمسح عند تحميلها، أو مكانها غير هذا كله */
export async function notOnAnyTrip(tx: Tx, session: SessionRow, row: ShipmentRow) {
  if (row.status !== "at_warehouse") return refuse("not_on_trip");
  if (row.currentBranchId === session.branchId) {
    return refuse("not_on_trip", "في مخزنك أصلاً، وليست من هذه الرحلة");
  }
  const { rows } = await tx.execute<{ name: string }>(
    sql`select name from branch_directory where id = ${row.currentBranchId}`,
  );
  const { name } = onlyRow(rows);
  return refuse("not_on_trip", `لم تُحمَّل في رحلة، ومسجلة في مخزن ${name}. ضعها جانباً وأخبرهم`);
}
