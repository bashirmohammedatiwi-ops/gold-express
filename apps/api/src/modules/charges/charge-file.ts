/** صف التحميل وسجله: قراءته مقفلاً، وتعديله، وما يُكتب فيه */
import type { ChargeEventKind } from "@dahab/shared";
import { eq, type SQL } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { chargeEvents, charges } from "../../db/schema/index.ts";
import type { Who } from "../cases/case-file.ts";

export type ChargeRow = typeof charges.$inferSelect;
type Values = typeof charges.$inferInsert;

/** بصلاحية النظام، بعد أن رآه المستخدم في نطاقه. من يناديها أقفل القضية أولاً */
export async function lockCharge(tx: Tx, where: SQL): Promise<ChargeRow | undefined> {
  const [row] = await elevated(tx, () => tx.select().from(charges).where(where).for("update"));
  return row;
}

export const addCharge = (tx: Tx, values: Values): Promise<ChargeRow> =>
  elevated(tx, async () => onlyRow(await tx.insert(charges).values(values).returning()));

export const saveCharge = (tx: Tx, id: number, values: Partial<Values>): Promise<ChargeRow> =>
  elevated(tx, async () =>
    onlyRow(await tx.update(charges).set(values).where(eq(charges.id, id)).returning()),
  );

export const addChargeEvent = (
  tx: Tx,
  chargeId: number,
  kind: ChargeEventKind,
  actor: Who,
  written: Partial<Pick<typeof chargeEvents.$inferInsert, "amount" | "paper" | "note">> = {},
) =>
  elevated(tx, () =>
    tx.insert(chargeEvents).values({
      chargeId,
      kind,
      actorId: actor?.id ?? null,
      actorName: actor?.fullName ?? null,
      ...written,
    }),
  );
