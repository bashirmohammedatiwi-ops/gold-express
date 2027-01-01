/** ماذا في قاعدة رجعت من النسخة، وهل يفتح .env أسرارها. لـproduction.sh rehearse، ولا يغيّر شيئاً */
import { isNotNull, max, sql } from "drizzle-orm";
import { loadConfig } from "../config.ts";
import { Db, onlyRow, type Tx } from "../db/client.ts";
import { merchantPeople, shipmentEvents, shipments, userSecrets } from "../db/schema/index.ts";
import { decryptSecret } from "../lib/crypto.ts";
import { requireEnv } from "./env.ts";

const { SECRETS_KEYS } = loadConfig();

const opens = (secret: string | null): boolean => {
  try {
    return secret !== null && decryptSecret(secret, SECRETS_KEYS) !== "";
  } catch {
    return false;
  }
};

async function storedSecrets(tx: Tx): Promise<(string | null)[]> {
  const ours = { secret: userSecrets.totpSecret };
  const theirs = { secret: merchantPeople.totpSecret };
  const rows = [
    ...(await tx.select(ours).from(userSecrets).where(isNotNull(ours.secret))),
    ...(await tx.select(theirs).from(merchantPeople).where(isNotNull(theirs.secret))),
  ];
  return rows.map(({ secret }) => secret);
}

const db = new Db(requireEnv("DATABASE_URL"));
const found = await db.asSystem(async (tx) => ({
  shipments: await tx.$count(shipments),
  last: onlyRow(await tx.select({ at: max(shipmentEvents.at) }).from(shipmentEvents)).at,
  isBalanced: onlyRow(
    (
      await tx.execute<{ fine: boolean }>(
        sql`select coalesce(sum(balance), 0) = 0 as fine from accounts`,
      )
    ).rows,
  ).fine,
  secrets: await storedSecrets(tx),
}));
await db.close();

const opened = found.secrets.filter(opens).length;
const baghdad = found.last?.toLocaleString("sv-SE", { timeZone: "Asia/Baghdad" });
console.log(`shipments: ${found.shipments}, and the last thing done to one: ${baghdad ?? "never"}`);
console.log(`the ledger balances: ${found.isBalanced ? "yes" : "NO"}`);
console.log(`authenticator secrets this .env opens: ${opened} of ${found.secrets.length}`);
// من لم يدخل في شهر تبديل المفتاح لا يُفتح سره، فالنقص وحده ليس خطأ
if (!found.isBalanced || (found.secrets.length > 0 && opened === 0)) process.exit(1);
