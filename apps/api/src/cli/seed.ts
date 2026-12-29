/** بيانات وهمية للتجربة فقط. الأسماء والأرقام مخترعة */
import { Client } from "pg";
import { loadConfig } from "../config.ts";
import { Db } from "../db/client.ts";
import { FolderStore } from "../lib/file-store.ts";
import { addAgreements } from "./demo/agreements.ts";
import { addAmountScenes } from "./demo/amount-scenes.ts";
import { addAppScene } from "./demo/app-scene.ts";
import { addAssistantScenes } from "./demo/assistant-scenes.ts";
import { addCarrierPortalScene } from "./demo/carrier-portal-scene.ts";
import { addCarrierScene, carrierDesk } from "./demo/carrier-scene.ts";
import { addCatalog, addStores } from "./demo/catalog.ts";
import { addChangeScenes } from "./demo/change-scenes.ts";
import { addChargeScenes } from "./demo/charge-scenes.ts";
import { addCompany } from "./demo/company.ts";
import { addCourierScene } from "./demo/courier-scene.ts";
import { addCustomerScenes } from "./demo/customer-scenes.ts";
import { addDownloadScenes } from "./demo/download-scenes.ts";
import { addFollowUpScenes } from "./demo/follow-up-scenes.ts";
import { addGoodsScenes } from "./demo/goods-scenes.ts";
import { addHandoverScenes } from "./demo/handover-scenes.ts";
import { addHelpScenes } from "./demo/help-scenes.ts";
import { addLinkHistory } from "./demo/link-history.ts";
import { addMerchantTeams } from "./demo/merchant-teams.ts";
import { addMessageScene } from "./demo/message-scene.ts";
import { addMoneyHistory } from "./demo/money-history.ts";
import { addMoneyScenes } from "./demo/money-scenes.ts";
import { DemoParcels } from "./demo/parcels.ts";
import { addPartnerScene } from "./demo/partner-scene.ts";
import { addPickupCheckScene } from "./demo/pickup-check-scene.ts";
import { addProblemScenes } from "./demo/problem-scenes.ts";
import { addReportScene } from "./demo/report-scene.ts";
import { addShipmentDays } from "./demo/shipment-days.ts";
import { addTicketScenes } from "./demo/ticket-scenes.ts";
import { requireEnv } from "./env.ts";

const DAYS = 10;
const PER_DAY = 600;

const config = loadConfig();
const isDevelopment = config.NODE_ENV !== "production" && !config.TRAINING;
/** نسخة التدريب على الإنترنت، فكلمة سرها ليست المكتوبة هنا */
const PASSWORD = isDevelopment ? "dahab-demo-2026" : requireEnv("TRAINING_PASSWORD");
const db = new Db(config.DATABASE_URL);
// الإعداد وحده لا يكفي: قد يُكتب بالخطأ أمام القاعدة الحقيقية
await db.assertTraining(!isDevelopment);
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
const merchantIds = najafMerchants.map(({ id }) => id);
const mine = { merchantId: first.id, storeId: mainStore.id };
const parcels = await DemoParcels.in(db, company, merchantIds.slice(1), PASSWORD);
await addAgreements(db, company.people, { agreed: agreed.id, pending: pending.id });
await addMessageScene(db, owner, config, company);
await addMoneyHistory(owner);
await addMoneyScenes(db, company, merchantIds);
await addDownloadScenes(db, company);
await addProblemScenes(db, company);
await addFollowUpScenes(db, company, parcels);
await addTicketScenes(db, company, parcels);
await addChangeScenes(db, company, parcels, mine);
await addAmountScenes(db, parcels, mine);
await addChargeScenes(db, company);
await addHandoverScenes(db, company, parcels, merchantIds);
const photos = new FolderStore(config.PHOTOS_DIR);
await addHelpScenes(db, photos, company, merchantIds);
await addGoodsScenes(db, photos, company, parcels);
await addCustomerScenes(db, first.id, mainStore.id, company);
await addAppScene(parcels, mine);
await addPickupCheckScene(db, photos, company, parcels);
await addPartnerScene(db, company, parcels, agreed, PASSWORD);
const desk = carrierDesk(db, config, company, parcels);
await addCarrierScene(desk);
await addCarrierPortalScene(desk, photos, PASSWORD);
await addLinkHistory(db);
await addReportScene(db, parcels.courier);
await addCourierScene(db, company, parcels, merchantIds.at(-1) ?? first.id, PASSWORD);
await addAssistantScenes(db, first.id);

await owner.end();
await db.close();
// كلمة سر التدريب لا تُطبع: الإعادة الليلية تكتب في سجل باقٍ
const password = isDevelopment ? PASSWORD : "TRAINING_PASSWORD";
console.log(`demo accounts 07700000001 to 07700000015, password: ${password}`);
