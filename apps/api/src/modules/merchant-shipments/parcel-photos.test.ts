/** صورة الطرد قبل أن نستلمه: من يضيفها، ومتى، ومن يراها بعد ذلك */
import { randomUUID } from "node:crypto";
import type { CaseDetail, DeliveryProof, OwnProblemSent, OwnShipment } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { newPhoto } from "../../../test/photo.ts";

const OWNER = "07801111111";
let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let store: number;
let otherStore: number;
let owner: Device;
let packing: Device;
let viewer: Device;

beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  const shops = `/api/merchants/${b.shop}/stores`;
  const open = async (name: string) => {
    const at = { name, branchId: b.najaf.id, address: null };
    return (await b.must<{ id: number }>(b.cookies.admin, "POST", shops, at)).id;
  };
  store = await open("الكرادة");
  otherStore = await open("المنصور");
  owner = await app.join(OWNER);
  packing = await hire("packing", "07823000001");
  viewer = await hire("viewer", "07823000002");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});
beforeEach(() => b.owner.query("truncate photos restart identity cascade"));

async function hire(job: string, phone: string): Promise<Device> {
  await owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  await owner.must("POST", "team", {
    ...{ fullName: job, phone, job, storeIds: [store], onlyOwn: false },
    ...{ code: app.codeOf(OWNER) },
  });
  return app.join(phone);
}
const create = async (storeId = store) =>
  (
    await owner.must<OwnShipment>("POST", "shipments", {
      ...{ requestId: randomUUID(), storeId, reference: null, recipientName: "رنا جبار" },
      ...{ recipientPhone: "07705550121", recipientPhone2: null, governorate: "basra" },
      ...{ areaId: b.areas.ashar, address: "قرب الجامع", codAmount: 45_000, declaredValue: null },
      ...{ pieces: 1, description: null, notes: null, allowOpen: false },
    })
  ).number;
const shoot = async (by: Device, number: string, bytes?: Buffer) =>
  b.app.inject({
    ...{ method: "POST", url: `/api/merchant-app/shipments/${number}/photos`, cookies: by.cookies },
    ...{ payload: bytes ?? (await newPhoto()), headers: { "content-type": "image/jpeg" } },
  });
const mustShoot = async (number: string): Promise<number> => {
  const res = await shoot(packing, number);
  expect(res.statusCode).toBe(200);
  return res.json().id;
};
const pickedUp = (number: string) =>
  b.owner.query(
    `update shipments set status = 'at_warehouse', holder_type = 'branch', current_branch_id = $1
     where number = $2`,
    [b.basra.id, number],
  );
const shown = async (by: Device, number: string) =>
  await by.must<OwnShipment>("GET", `shipments/${number}`);
const opens = async (cookie: string, id: number) =>
  (await b.call(cookie, "GET", `/api/photos/${id}`)).statusCode;

describe("التصوير", () => {
  test("ثلاث صور قبل أن نستلمها، ثم لا تُضاف. وإعادة الإرسال لا تكرر", async () => {
    const number = await create();
    expect(await shown(owner, number)).toMatchObject({ photos: [], mayPhoto: true });
    const same = await newPhoto();
    const sent = await Promise.all([shoot(packing, number, same), shoot(packing, number, same)]);
    expect(new Set(sent.map((res) => res.json().id)).size).toBe(1);
    await mustShoot(number);
    await mustShoot(number);
    expect((await shoot(packing, number)).json()).toMatchObject({ code: "enough_photos" });
    const full = await shown(owner, number);
    expect(full.photos).toHaveLength(3);
    expect(full.mayPhoto).toBe(false);
  });

  test("بعد أن نستلمها لا تُضاف صورة، وما صُوّر قبلها يبقى", async () => {
    const number = await create();
    const id = await mustShoot(number);
    await pickedUp(number);
    expect((await shoot(packing, number)).json()).toMatchObject({ code: "already_picked_up" });
    expect(await shown(owner, number)).toMatchObject({ photos: [{ id }], mayPhoto: false });

    const dropped = await create();
    await owner.must("POST", `shipments/${dropped}/cancel`);
    expect((await shoot(packing, dropped)).body).toContain("أُلغيت هذه الشحنة");
  });

  test("صورة شحنة لا تصلح لشحنة أخرى", async () => {
    const bytes = await newPhoto();
    expect((await shoot(packing, await create(), bytes)).statusCode).toBe(200);
    const other = await shoot(packing, await create(), bytes);
    expect(other.statusCode).toBe(422);
    expect(other.json().fields.photo).toContain("شحنة أخرى");
  });

  test("من لا ينشئ ولا يسلّم لا يصوّر، وما ليس صورة مرفوض", async () => {
    const number = await create();
    expect((await shoot(viewer, number)).statusCode).toBe(403);
    expect((await shoot(packing, await create(otherStore))).statusCode).toBe(404);
    expect((await shoot(packing, number, Buffer.from("x"))).statusCode).toBe(422);
    expect((await packing.call("POST", `shipments/${number}/photos`, {})).statusCode).toBe(422);
    expect(await shown(viewer, number)).toMatchObject({ mayPhoto: false });
  });

  test("صور الطرود لا تأخذ من عدد صور المشاكل", async () => {
    await mustShoot(await create());
    await b.owner.query(
      `insert into photos (merchant_id, member_id, stored_as, small_as, hash, bytes, width, height)
       select merchant_id, member_id, 'x', 'x', n::text, 1, 1, 1 from photos, generate_series(1, 60) n`,
    );
    await b.owner.query(`insert into parcel_photos (photo_id, shipment_id)
      select p.id, pp.shipment_id from photos p, parcel_photos pp where p.hash <> '' and p.stored_as = 'x'`);
    await owner.photo();
    await mustShoot(await create());
  });
});

describe("من يراها", () => {
  test("فريق التاجر، والفرع الذي وصلته، لا فرع لم تمر به", async () => {
    const number = await create();
    const id = await mustShoot(number);
    expect((await viewer.call("GET", `photos/${id}`)).statusCode).toBe(200);
    await pickedUp(number);
    expect(await opens(b.cookies.store, id)).toBe(200);
    expect(await opens(b.cookies.mosulManager, id)).toBe(404);
    const proof = await b.must<DeliveryProof>(
      ...([b.cookies.store, "GET", `/api/shipments/${number}/proof`] as const),
    );
    expect(proof).toMatchObject({ photos: [], packed: [{ id }] });
  });

  test("وصلت تالفة: تظهر في القضية بجانب صور التلف، ولا تُخلط بها", async () => {
    const number = await create();
    const id = await mustShoot(number);
    await pickedUp(number);
    const { ticket } = await owner.must<OwnProblemSent>("POST", "tickets", {
      ...{ requestId: randomUUID(), problem: "damaged", number, payoutId: null },
      ...{ isCourier: false, text: null, photoIds: [await owner.photo(), await owner.photo()] },
    });
    const { rows } = await b.owner.query("select case_id from tickets where id = $1", [ticket.id]);
    const path = `/api/cases/${rows[0].case_id}`;
    const file = await b.must<CaseDetail>(b.cookies.admin, "GET", path);
    expect(file.photos).toHaveLength(2);
    expect(file.packed.map((photo) => photo.id)).toEqual([id]);
  });

  test("القاعدة نفسها: لا يربط أحد صورة غيره، ولا تتبدل صورة ولا تُحذف", async () => {
    const number = await create();
    const his = await owner.photo();
    const { rows } = await b.owner.query("select id from merchant_members where job = 'packing'");
    const member = { id: rows[0].id, merchantId: b.shop } as never;
    const link = b.db.asMember(member, (tx) =>
      tx.execute(sql`insert into parcel_photos (photo_id, shipment_id)
        select ${his}, id from shipments where number = ${number}`),
    );
    await expect(link).rejects.toThrow();
    const erase = b.db.asSystem((tx) => tx.execute("delete from parcel_photos"));
    await expect(erase).rejects.toThrow();
  });
});

test("تُحذف بعد نصف سنة من انتهاء شحنتها، لا قبله", async () => {
  const number = await create();
  await mustShoot(number);
  await b.owner.query("update photos set created_at = created_at - interval '400 days'");
  const left = async () => {
    await b.app.background.runNow("old_photos");
    return (await shown(owner, number)).photos.length;
  };
  expect(await left()).toBe(1);
  const ended = (days: number) =>
    b.owner.query(
      `update shipments set status = 'cancelled',
         status_changed_at = now() - make_interval(days => $2) where number = $1`,
      [number, days],
    );
  await ended(179);
  expect(await left()).toBe(1);
  await ended(181);
  expect(await left()).toBe(0);
});
