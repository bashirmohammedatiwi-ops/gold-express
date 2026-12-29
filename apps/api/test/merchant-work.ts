import { randomUUID } from "node:crypto";
import type { OwnShipment, OwnShipmentCounts, OwnShipmentList } from "@dahab/shared";
import { sql } from "drizzle-orm";
import type { Member } from "../src/lib/member.ts";
import type { BranchWork } from "./branch-work.ts";
import { createMerchantApp, type Device } from "./merchant-app.ts";

export const OWNER_PHONE = "07801111111";
export const OTHER_OWNER_PHONE = "07802222222";

/** تاجر يعمل: صاحبه وفريقه ومتاجره وطلباته. وبجانبه صاحب تاجر آخر لا يرى منها شيئاً */
export async function createMerchantWork(b: BranchWork) {
  const app = createMerchantApp(b);
  const owner = await app.join(OWNER_PHONE);
  const stranger = await app.join(OTHER_OWNER_PHONE);
  let next = 0;

  const store = async (name: string, merchantId = b.shop, branch = b.najaf): Promise<number> =>
    (
      await b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${merchantId}/stores`, {
        ...{ name, branchId: branch.id, address: null },
      })
    ).id;
  const hire = async (job: string, storeIds: number[] = [], over: object = {}) => {
    const phone = `0784${String(3_000_000 + next++)}`;
    await owner.must("POST", "owner-code");
    await b.owner.query("delete from login_throttle where key like 'code:%'");
    const { id } = await owner.must<{ id: number }>("POST", "team", {
      ...{ fullName: `${job} ${next}`, phone, job, storeIds, onlyOwn: false },
      ...{ code: app.codeOf(OWNER_PHONE), ...over },
    });
    return { id, phone, device: await app.join(phone) };
  };

  const body = (over: object = {}) => ({
    ...{ requestId: randomUUID(), storeId: null, reference: null, recipientName: "رنا جبار" },
    ...{ recipientPhone: "07705550121", recipientPhone2: null, governorate: "basra" },
    ...{ areaId: b.areas.ashar, address: "قرب الجامع", codAmount: 45_000, declaredValue: null },
    ...{ pieces: 1, description: null, notes: null, allowOpen: false, ...over },
  });
  const create = async (over: object = {}, by: Device = owner): Promise<string> =>
    (await by.must<OwnShipment>("POST", "shipments", body(over))).number;
  const open = (number: string, by: Device = owner) =>
    by.must<OwnShipment>("GET", `shipments/${number}`);
  const numbers = async (query: string, by: Device = owner): Promise<string[]> =>
    (await by.must<OwnShipmentList>("GET", `shipments?${query}`)).items.map(({ number }) => number);
  const counts = (by: Device = owner) => by.must<OwnShipmentCounts>("GET", "shipment-counts");
  /** يضعها حيث يريد الاختبار، بلا إعادة طريقها كله */
  const put = (number: string, columns: string) =>
    b.owner.query(`update shipments set ${columns} where number = $1`, [number]);
  /** عدد ما كُتب بهذا الفعل في السجل */
  const logged = async (action: string): Promise<number> =>
    (await b.owner.query("select count(*)::int as n from audit_log where action = $1", [action]))
      .rows[0].n;
  /** صاحب كل حساب في القاعدة، ليُسأل العزل فيها مباشرة بلا السيرفر */
  const members = (
    await b.owner.query<{ id: number; merchantId: number }>(
      `select id, merchant_id as "merchantId" from merchant_members where job = 'owner' order by id`,
    )
  ).rows;
  /** كأن خطأ في الكود نسي الشروط كلها، فلم يبق إلا القاعدة */
  const query = async (merchantId: number, text: string, memberId?: number) => {
    const owner = members.find((one) => one.merchantId === merchantId);
    const member = { merchantId, id: memberId ?? owner?.id } as Member;
    return (await b.db.asMember(member, (tx) => tx.execute(sql.raw(text)))).rows;
  };

  return {
    ...{
      app,
      owner,
      stranger,
      store,
      hire,
      body,
      create,
      open,
      numbers,
      counts,
      put,
      logged,
      query,
    },
  };
}
export type MerchantWork = Awaited<ReturnType<typeof createMerchantWork>>;
