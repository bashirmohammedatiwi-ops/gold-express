/** بيانات وهمية للتجربة فقط. الأسماء والأرقام مخترعة */
import { Client } from "pg";
import { loadConfig } from "../config.ts";
import { Db } from "../db/client.ts";
import { FileStore } from "../lib/file-store.ts";
import { addAgreements } from "./demo/agreements.ts";
import { addAmountScenes } from "./demo/amount-scenes.ts";
import { addCatalog, addStores } from "./demo/catalog.ts";
import { addChangeScenes } from "./demo/change-scenes.ts";
import { addChargeScenes } from "./demo/charge-scenes.ts";
import { addCompany } from "./demo/company.ts";
import { addCourierScene } from "./demo/courier-scene.ts";
import { addCustomerScenes } from "./demo/customer-scenes.ts";
import { addDownloadScenes } from "./demo/download-scenes.ts";
import { addFollowUpScenes } from "./demo/follow-up-scenes.ts";
import { addHandoverScenes } from "./demo/handover-scenes.ts";
import { addHelpScenes } from "./demo/help-scenes.ts";
import { addMerchantTeams } from "./demo/merchant-teams.ts";
import { addMoneyHistory } from "./demo/money-history.ts";
import { addMoneyScenes } from "./demo/money-scenes.ts";
import { addProblemScenes } from "./demo/problem-scenes.ts";
import { addShipmentDays } from "./demo/shipment-days.ts";
import { addTicketScenes } from "./demo/ticket-scenes.ts";
import { requireEnv } from "./env.ts";

if (process.env.NODE_ENV === "production") throw new Error("seed is for development only");

const PASSWORD = "dahab-demo-2026";
const DAYS = 10;
const PER_DAY = 600;

const db = new Db(requireEnv("DATABASE_URL"));
const owner = new Client({ connectionString: requireEnv("MIGRATION_DATABASE_URL") });
await owner.connect();

const { company, najafMerchants, stores } = await db.asSystem(async (tx) => {
  const company = await addCompany(tx, PASSWORD);
  const merchants = await addCatalog(tx, company.branches);
  const najafMerchants = merchants.filter(({ branchId }) => branchId === company.najaf.id);
  const [first] = najafMerchants;
  const karbala = company.branches.find(({ code }) => code === "KRB");
  if (!first || !karbala) throw new Error("demo data is incomplete");
  const stores = await addStores(tx, first.id, company.najaf, karbala);
  await addMerchantTeams(tx, merchants, first, stores, company, PASSWORD);
  return { company, najafMerchants, stores };
});
await addShipmentDays(owner, DAYS, PER_DAY);
const [first, agreed, pending] = najafMerchants;
const [mainStore] = stores;
if (!first || !agreed || !pending || !mainStore) throw new Error("demo data is incomplete");
await addAgreements(db, company.people, { agreed: agreed.id, pending: pending.id });
await addMoneyHistory(owner);
await addMoneyScenes(
  db,
  company,
  najafMerchants.map(({ id }) => id),
);
await addDownloadScenes(db, company);
await addProblemScenes(db, company);
await addFollowUpScenes(db, company);
await addTicketScenes(db, company);
await addChangeScenes(db, company);
await addAmountScenes(db);
await addChargeScenes(db, company);
await addHandoverScenes(
  db,
  company,
  najafMerchants.map(({ id }) => id),
);
await addHelpScenes(
  db,
  new FileStore(loadConfig().PHOTOS_DIR),
  company,
  najafMerchants.map(({ id }) => id),
);
await addCustomerScenes(db, first.id, mainStore.id, company);
// ثلاثة الأخيرة لها طلبات استلام في المشهد السابق
const [asking] = najafMerchants.slice(1, -3);
await addCourierScene(
  db,
  company,
  { delivering: najafMerchants.at(-1)?.id ?? first.id, asking: asking?.id ?? first.id },
  PASSWORD,
);

await owner.end();
await db.close();
console.log(`demo accounts 07700000001 to 07700000011, password: ${PASSWORD}`);
