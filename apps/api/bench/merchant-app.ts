/** تطبيق التاجر عند أكبر تاجر: كل قسم، وكل طريقة بحث، والأعداد، وفتح شحنة */
import { randomBytes, randomUUID } from "node:crypto";
import { OWN_VIEW_CODES, OWN_VIEWS, UPLOAD_LIMITS } from "@dahab/shared";
import { onlyRow } from "../src/db/client.ts";
import { NO_REQUEST } from "../src/lib/audit.ts";
import { Events } from "../src/lib/events.ts";
import type { SignedMember } from "../src/lib/member.ts";
import { memberAsker } from "../src/modules/customers/asker.ts";
import { CustomerCardService } from "../src/modules/customers/customer-card.service.ts";
import { PhoneMarks } from "../src/modules/customers/phone-marks.ts";
import { OwnHandoversService } from "../src/modules/handovers/own-handovers.service.ts";
import { OwnCompensationsReader } from "../src/modules/merchant-help/own-compensations.reader.ts";
import { OwnTicketsService } from "../src/modules/merchant-help/own-tickets.service.ts";
import { OwnMoneyService } from "../src/modules/merchant-money/own-money.service.ts";
import { OwnShipmentsReader } from "../src/modules/merchant-shipments/own-shipments.reader.ts";
import { OwnShipmentsWriter } from "../src/modules/merchant-shipments/own-shipments.writer.ts";
import { ShipmentUploads } from "../src/modules/shipment-uploads/shipment-uploads.service.ts";
import { createFrom } from "../src/modules/shipment-uploads/upload-creator.ts";
import { memberUploader } from "../src/modules/shipment-uploads/uploader.ts";
import { OperationsService } from "../src/modules/shipments/operations.service.ts";
import { db, OPEN, owner, record, timed } from "./harness.ts";

const ROUNDS = 8;
/** البطاقة تظهر والموظف يكتب */
const CARD = 150;
const READ_FILE = 3000;
const BATCH = 3000;

async function each(name: string, run: () => Promise<unknown>, most = OPEN) {
  const times: number[] = [];
  for (let round = 0; round < ROUNDS; round++) times.push(await timed(run));
  record(`تطبيق التاجر: ${name}`, most, times);
}

export async function measureMerchantApp() {
  const { rows } = await owner.query<{ id: number; merchantId: number; number: string }>(
    `select mm.id, m.id as "merchantId", (select s.number from shipments s
       where s.merchant_id = m.id order by s.id desc limit 1) as number
     from merchants m join merchant_members mm on mm.merchant_id = m.id and mm.job = 'owner'
     where m.phone = '07999999999'`,
  );
  const [big] = rows;
  if (!big) throw new Error("the big merchant has no owner");
  const member: SignedMember = {
    ...{ id: big.id, merchantId: big.merchantId, personId: "", phone: "", fullName: "" },
    ...{
      merchantName: "",
      branchId: 100,
      isMerchantActive: true,
      isHeld: false,
      job: "owner",
      powers: [],
    },
    ...{ allStores: true, storeIds: [], onlyOwn: false, governorates: [] },
    ...{ discountPerShipment: 0, discountPerDay: 0 },
  };
  const reader = new OwnShipmentsReader(db, "");
  for (const view of OWN_VIEW_CODES)
    await each(OWN_VIEWS[view], () => reader.list(member, { view }));
  for (const [name, q] of [
    ["بحث باسم متكرر", "زبون"],
    ["بحث باسم غير موجود", "شمخي"],
    ["بحث بأربعة أرقام غير موجودة", "0000000"],
    ["بحث بهاتف كامل", "07820000500"],
    ["بحث برقم الوصل", "REF-1"],
  ] as const) {
    await each(name, () => reader.list(member, { view: "running", q }));
  }
  await each("الأعداد", () => reader.counts(member));
  await each("فتح شحنة", () => reader.get(member, big.number));
  await measureUpload(member);
  const handovers = new OwnHandoversService(db, new OperationsService(db, new Events()));
  await each("ما ينتظر استلاماً", () => handovers.work(member));
  await each("ما سلّمه واستلمه", () => handovers.list(member, {}));
  const money = new OwnMoneyService(db);
  await each("مالي", () => money.get(member));
  await each("ينتظر نقد المندوبين", () => money.dues(member, { place: "waiting" }));
  const { items } = await money.payouts(member, {});
  const payoutId = items[0]?.id;
  await each("شحنات كشف", () => money.dues(member, { payoutId }));
  await each("الكشوف", () => money.payouts(member, {}));
  await each("ما يصله إذا طلب جزءاً", () => money.offer(member, 5_000_000));
  const tickets = new OwnTicketsService(db);
  const compensations = new OwnCompensationsReader(db);
  await each("المساعدة", () => compensations.help(member));
  await each("طلباته السابقة", () => tickets.list(member, {}));
  const [ticket] = (await tickets.list(member, {})).items;
  await each("فتح طلب", () => tickets.get(member, ticket?.id ?? 0));
  await each("التعويضات", () => compensations.list(member, {}));
  const service: SignedMember = { ...member, job: "customer_service", allStores: false };
  await each("طلبات يراها موظف متجر", () => tickets.list(service, {}));
  await measureCard(member);
}

async function measureCard(member: SignedMember) {
  const card = new CustomerCardService(db, new PhoneMarks([randomBytes(32)]));
  const { rows } = await owner.query<{ phone: string }>(
    "select recipient_phone as phone from shipments where status = 'returned' order by id desc limit 1",
  );
  const asked = { merchantId: member.merchantId, phone: onlyRow(rows).phone };
  const look = () => card.look(memberAsker(member), asked, NO_REQUEST);
  await each("بطاقة الزبون ودرجته", look, CARD);
}

/** ملف بأقصى حجم، وأسطره مختلفة في كل مرة فلا تُحسب مكررة */
async function measureUpload(member: SignedMember) {
  const uploads = new ShipmentUploads();
  const by = memberUploader(db, new OwnShipmentsWriter(db, new Events(), ""), member);
  const about = { name: "x", store: null, merchantId: member.merchantId };
  let phone = Date.now() % 1_000_000_000;
  const file = () => {
    const rows = Array.from({ length: UPLOAD_LIMITS.rows }, (_, i) =>
      [randomUUID(), `07${++phone}`, "البصرة", "حي لا نعرفه", `شارع ${i}`, 45_000].join(","),
    );
    return Buffer.from(["رقم الطلب,الهاتف,المحافظة,المنطقة,العنوان,المبلغ", ...rows].join("\n"));
  };
  const read: number[] = [];
  let id = 0;
  for (let round = 0; round < ROUNDS; round++) {
    read.push(
      await timed(async () => {
        ({ id } = await uploads.receive(by, file(), about, NO_REQUEST));
      }),
    );
  }
  record("تطبيق التاجر: قراءة ملف فيه 1,000 شحنة", READ_FILE, read);
  await each("إنشاء 100 شحنة من ملف", () => createFrom(by, id, false, NO_REQUEST), BATCH);
}
