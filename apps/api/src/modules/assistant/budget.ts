/** حد الكلفة الشهري. عنده يقف المساعد ويعمل النموذج العادي */
import { ASSISTANT_COST_ALERT, isoDayOf } from "@dahab/shared";
import { eq, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { assistantMonths, assistantSettings } from "../../db/schema/index.ts";

const MICROS = 1_000_000;
const thisMonth = (): string => `${isoDayOf(new Date()).slice(0, 7)}-01`;

/** بصلاحية النظام: الحد وما يُرد عليه تلقائياً لا يقرؤهما التاجر */
export const settingsOf = async (tx: Tx) =>
  onlyRow(await elevated(tx, () => tx.select().from(assistantSettings)));

/** بصلاحية النظام: التاجر لا يقرأ ما صُرف */
export async function monthOf(tx: Tx, capUsd: number) {
  const [row] = await elevated(tx, () =>
    tx.select().from(assistantMonths).where(eq(assistantMonths.month, thisMonth())),
  );
  const { spentMicros = 0, chats = 0, tickets = 0 } = row ?? {};
  const spentUsd = spentMicros / MICROS;
  return {
    spentUsd,
    chats,
    tickets,
    isNearCap: spentUsd >= capUsd * ASSISTANT_COST_ALERT,
    isOver: spentUsd >= capUsd,
  };
}

export async function hasBudget(tx: Tx): Promise<boolean> {
  const { capUsd } = await settingsOf(tx);
  return !(await monthOf(tx, capUsd)).isOver;
}

/** يُكتب بعد كل محاولة، نجحت أو فشلت، فالمزود يحسبهما */
export async function spendOn(db: Db, what: "chats" | "tickets", micros: number): Promise<void> {
  await db.asSystem((tx) =>
    tx
      .insert(assistantMonths)
      .values({ month: thisMonth(), spentMicros: micros, [what]: 1 })
      .onConflictDoUpdate({
        target: assistantMonths.month,
        set: {
          spentMicros: sql`${assistantMonths.spentMicros} + ${micros}`,
          [what]: sql`${assistantMonths[what]} + 1`,
        },
      }),
  );
}
