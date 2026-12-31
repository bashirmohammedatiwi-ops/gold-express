/** أبواب من هم خارج اللوحة: بوابة التاجر، وبوابة شركة التوصيل، وتطبيق المندوب */
import { addDays, isoDayOf } from "@dahab/shared";
import { newToken, sha256 } from "../src/lib/crypto.ts";
import { openSession } from "../src/modules/carrier-portal/carrier-sessions.ts";
import { openMemberSession } from "../src/modules/merchant-team/member-sessions.ts";
import { db, measure, OPEN, onlyId, owner, PAGE, type Session, signIn } from "./harness.ts";

const TODAY = isoDayOf(new Date());
const MONTH = `from=${addDays(TODAY, -29)}&to=${TODAY}`;

/** يدخل صاحب حساب التاجر من جهاز جديد، بلا كلمته */
export async function enterMerchant(phone: string): Promise<Session> {
  const personId = await onlyId("select id from merchant_people where phone = $1", [phone]);
  const deviceId = await onlyId(
    "insert into merchant_devices (person_id, token_hash) values ($1, $2) returning id",
    [personId, sha256(newToken())],
  );
  const token = await db.asSystem((tx) => openMemberSession(tx, { id: personId, phone }, deviceId));
  return { dahab_merchant: token };
}

export async function enterCarrier(phone: string): Promise<Session> {
  const userId = await onlyId("select id from carrier_users where phone = $1", [phone]);
  const deviceId = await onlyId(
    "insert into carrier_devices (user_id, token_hash) values ($1, $2) returning id",
    [userId, sha256(newToken())],
  );
  return { dahab_carrier: await db.asSystem((tx) => openSession(tx, userId, deviceId)) };
}

export async function measureDoors() {
  await measureMerchantDoor("تاجر له 876 ألف شحنة", await enterMerchant("07999999999"));
  await measureMerchantDoor("تاجر", await enterMerchant("07800010103"));
  await measureCarrierDoor();
  await measureCarrierDesk();
  await measureCourierDoor();
}

async function measureMerchantDoor(who: string, session: Session) {
  const open = (name: string, path: string, target = OPEN) =>
    measure(`بوابة التاجر: ${name}، ${who}`, target, session, [`/api/merchant-app/${path}`]);
  await open("من هو", "me");
  await open("تقرير شهر", `report?${MONTH}`, PAGE);
  await open("أسعاره", "prices");
  await open("زبائنه", "customer-list");
  await open("بحث في زبائنه", "customer-list?q=0782000");
  await open("مواده", "goods");
  await open("متاجره", "stores");
  await open("ما يُسأل عنه مع البضاعة", "goods-asked");
  await open("إشعاراته", "notices");
  await open("كم إشعاراً لم يقرأ", "notices/unread");
  await open("رسائل زبائنه", "phone-messages");
  await open("طلباته في شهر", `shipments?view=delivered&${MONTH}`);
  await open("طلباته في محافظة", "shipments?view=delivered&governorate=najaf");
  await open("ما ينتظر أخذه", "ready-parcels");
  await open("طلبات تأخرت", "late-shipments");
  await open("فريقه", "team");
  await open("سجل فريقه", "team-log");
  await open("قوالبه وقنوات بيعه", "presets");
  await open("مفاتيح ربطه", "keys");
  await open("مستحقاته", "dues");
  await open("ما يُدفع له الآن", "payout-offer?amount=1000000");
  await open("تعويضاته", "compensations");
  await open("تذاكر تنتظره", "tickets/attention");
  await open("ما عندنا منها", "shipments?view=running&place=company");
}

async function measureCarrierDoor() {
  const session = await enterCarrier("07910000001");
  const { rows } = await owner.query<{ number: string }>(
    `select s.number from carrier_parcels p join shipments s on s.id = p.shipment_id
     where p.carrier_id = (select carrier_id from carrier_users where phone = '07910000001') and p.status = 'held'
     order by p.id limit 20`,
  );
  const open = (name: string, paths: string[], target = PAGE) =>
    measure(
      `بوابة شركة التوصيل: ${name}`,
      target,
      session,
      paths.map((path) => `/api/carrier-app/${path}`),
    );
  await open("الرئيسية", ["home"]);
  await open("ما بعهدتها", ["parcels"]);
  await open("ما انتهى عندها", ["parcels?view=ended"]);
  await open("محافظة واحدة", ["parcels?governorate=najaf"]);
  await open(
    "بحث برقم",
    rows.map(({ number }) => `parcels?search=${number}`),
    OPEN,
  );
  await open(
    "فتح شحنة",
    rows.map(({ number }) => `parcels/${number}`),
    OPEN,
  );
  await open("حسابها", ["account"]);
  await open("أسطر حسابها", ["lines"]);
  await open("تسوياتها", ["settlements"]);
  await open("مطابقاتها", ["reconciliations"]);
  await open("من يدخل", ["users"]);
  const id = await latestReconciliation();
  await open("مطابقة", [`reconciliations/${id}`]);
  await open("فروق مطابقة", [`reconciliations/${id}/rows`]);
}

const CARRIER = "(select carrier_id from carrier_users where phone = '07910000001')";
const latestReconciliation = () =>
  onlyId(`select max(id) as id from carrier_reconciliations where carrier_id = ${CARRIER}`);

/** الشركة نفسها كما تراها الإدارة */
async function measureCarrierDesk() {
  const company = await signIn("role = 'hq_admin' and is_active");
  const carrier = await onlyId(`select ${CARRIER} as id`);
  const reconciliation = await latestReconciliation();
  const open = (name: string, path: string) =>
    measure(`شركة توصيل: ${name}`, PAGE, company, [`/api/${path}`]);
  await open("قائمة الشركات", "carriers");
  await open("ملفها", `carriers/${carrier}`);
  await open("شحناتها", `carriers/${carrier}/parcels`);
  await open("أسطرها", `carriers/${carrier}/lines`);
  await open("مطابقاتها", `carriers/${carrier}/reconciliations`);
  await open("مطابقة", `carrier-reconciliations/${reconciliation}`);
  await open("أسطر مطابقة", `carrier-reconciliations/${reconciliation}/rows`);
  await open("بحث في مطابقة", `carrier-reconciliations/${reconciliation}/rows?search=C100`);
  await open("من يدخل بوابتها", `carriers/${carrier}/users`);
}

async function measureCourierDoor() {
  const { rows } = await owner.query<{ id: string; manifest: number }>(
    `select m.courier_id as id, max(m.id) as manifest from courier_manifests m
     where m.branch_id = 100 group by 1 order by count(*) desc limit 1`,
  );
  const [busiest] = rows;
  if (!busiest) throw new Error("no manifests in branch 100");
  const session = await signIn(`id = '${busiest.id}'`);
  const open = (name: string, path: string) =>
    measure(`تطبيق المندوب: ${name}`, OPEN, session, [`/api/courier-app/${path}`]);
  await open("قائمته", "day");
  await open("كشوفه", "manifests");
  await open("كشف واحد", `manifests/${busiest.manifest}`);
  await open("أيامه", "days");
  await open("إشعاراته", "notices");
  await open("كم إشعاراً لم يقرأ", "notices/unread");
  await open("أسباب التعثر", "reasons");
  await open("مندوبوه", "team");
}
