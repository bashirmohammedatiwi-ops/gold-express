/** صور البلاغات: ما يُقبل منها، ومن يفتحها، ومتى يُحذف ملفها */
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CaseDetail, OwnProblemSent, OwnTicket, TicketDetail } from "@dahab/shared";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { newPhoto } from "../../../test/photo.ts";

let w: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let owner: Device;
let other: Device;
let shop: { id: number; storeId: number };
/** الدعم في فرع التاجر، وفرع آخر لا علاقة له */
let support: string;
let elsewhere: string;

beforeAll(async () => {
  w = await createBranchWork();
  app = createMerchantApp(w);
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  elsewhere = await w.signIn(await w.addPerson("support", "branch", { branchId: w.mosul.id }));
  shop = await openShop("07870000001");
  await openShop("07870000002");
  owner = await app.join("07870000001");
  other = await app.join("07870000002");
});
afterAll(() => w.close());
beforeEach(async () => {
  await w.owner.query("truncate photos restart identity cascade");
});

async function openShop(phone: string) {
  const merchant = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
    ...{ name: "أزياء البصرة", phone, branchId: w.basra.id },
    ...{ address: null, goodsType: null, allowOpen: false },
  });
  const store = await w.must<{ id: number }>(
    w.cookies.admin,
    "POST",
    `/api/merchants/${merchant.id}/stores`,
    { name: "المتجر", branchId: w.najaf.id, address: null },
  );
  return { id: merchant.id, storeId: store.id };
}

const send = (his: Device, payload: Buffer, type = "image/jpeg", query = "") =>
  w.app.inject({
    ...{ method: "POST", url: `/api/merchant-app/photos${query}`, cookies: his.cookies, payload },
    headers: { "content-type": type },
  });
const shipped = () => w.stored({ merchantId: shop.id, storeId: shop.storeId });
const problem = (over: object) => ({
  ...{ requestId: randomUUID(), problem: "damaged", number: null, payoutId: null },
  ...{ isCourier: false, text: null, photoIds: [] },
  ...over,
});
const report = async (over: object) =>
  (await owner.must<OwnProblemSent>("POST", "tickets", problem(over))).ticket;
const opened = async (his: Device, id: number, size = "full") =>
  (await his.call("GET", `photos/${id}?size=${size}`)).statusCode;
const seenBy = async (cookie: string, id: number) =>
  (await w.call(cookie, "GET", `/api/photos/${id}`)).statusCode;
const damaged = async () => {
  const photoIds = [await owner.photo(), await owner.photo()];
  return { photoIds, ticket: await report({ number: await shipped(), photoIds }) };
};
const ticketSeen = (cookie: string, id: number) =>
  w.must<TicketDetail>(cookie, "GET", `/api/tickets/${id}`);
const storedFiles = async () =>
  (await readdir(join(tmpdir(), "dahab-test-photos"), { recursive: true })).filter(
    (name) => name.length > 30,
  );
const cleanUp = () => w.app.background.runNow("old_photos");
const age = (days: number) =>
  w.owner.query("update photos set created_at = created_at - make_interval(days => $1)", [days]);

describe("ما يُقبل", () => {
  test("تُحفظ مصغّرة بصيغة واحدة، بلا موقع التقاطها ولا اسم الجهاز", async () => {
    const sent = await newPhoto(4000, 3000);
    expect(sent.includes("SECRET-PHONE")).toBe(true);
    const id = await owner.photo(sent);
    const full = (await owner.call("GET", `photos/${id}`)).rawPayload;
    const small = (await owner.call("GET", `photos/${id}?size=small`)).rawPayload;
    expect(await sharp(full).metadata()).toMatchObject({
      format: "webp",
      width: 1600,
      height: 1200,
    });
    expect(await sharp(small).metadata()).toMatchObject({ width: 320, height: 240 });
    expect((await sharp(full).metadata()).exif).toBeUndefined();
    expect(small.length).toBeLessThan(full.length);
  });

  test("الصورة المقلوبة تُحفظ معتدلة", async () => {
    const turned = await sharp(await newPhoto())
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const id = await owner.photo(turned);
    const { rawPayload } = await owner.call("GET", `photos/${id}`);
    expect(await sharp(rawPayload).metadata()).toMatchObject({ width: 480, height: 640 });
  });

  test("ما ليس صورة يُرفض، ولو قال إنه صورة", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
    expect((await send(owner, svg)).statusCode).toBe(422);
    expect((await send(owner, Buffer.from("<script>"), "image/png")).statusCode).toBe(422);
    expect((await send(owner, Buffer.from("x"), "text/html")).statusCode).toBe(415);
    expect((await owner.call("POST", "photos", { a: 1 })).statusCode).toBe(422);
    const huge = Buffer.alloc(5 * 1024 * 1024 + 1);
    expect((await send(owner, huge)).statusCode).toBe(413);
  });

  test("الصورة الكبيرة لا تُقبل في بقية المسارات", async () => {
    const res = await w.app.inject({
      ...{ method: "POST", url: "/api/merchant-app/tickets", cookies: owner.cookies },
      ...{ payload: Buffer.alloc(300 * 1024), headers: { "content-type": "image/jpeg" } },
    });
    expect(res.statusCode).toBe(413);
  });

  test("الصورة نفسها مرتين تبقى واحدة، ولو وصلتا معاً", async () => {
    const bytes = await newPhoto();
    const ids = await Promise.all([owner.photo(bytes), owner.photo(bytes), owner.photo(bytes)]);
    expect(new Set(ids).size).toBe(1);
  });

  test("وقت الالتقاط من التطبيق، ولا يكون في المستقبل", async () => {
    const at = async (query: string) =>
      (await send(owner, await newPhoto(), "image/jpeg", query)).json().takenAt;
    expect(await at("?takenAt=2026-01-02T10:00:00.000Z")).toBe("2026-01-02T10:00:00.000Z");
    expect(new Date(await at("?takenAt=2090-01-01T00:00:00.000Z")).getTime()).toBeLessThan(
      Date.now() + 1000,
    );
    expect(await at("")).toBeNull();
  });

  test("60 صورة في اليوم للموظف", async () => {
    await owner.photo();
    await w.owner.query(
      `insert into photos (merchant_id, member_id, stored_as, small_as, hash, bytes, width, height)
       select merchant_id, member_id, 'x', 'x', n::text, 1, 1, 1 from photos, generate_series(1, 59) n`,
    );
    expect((await send(owner, await newPhoto())).statusCode).toBe(429);
    expect((await send(other, await newPhoto())).statusCode).toBe(200);
  });

  test("من لم يدخل لا يرفع", async () => {
    expect((await send(app.device(), await newPhoto())).statusCode).toBe(401);
  });
});

describe("مع البلاغ", () => {
  test("التالفة تحتاج صورتين مختلفتين، وغير بضاعته صورة", async () => {
    const number = await shipped();
    const one = await owner.photo();
    const refused = async (over: object) =>
      (await owner.call("POST", "tickets", problem({ number, ...over }))).json();
    expect(await refused({})).toMatchObject({ fields: { photoIds: expect.any(String) } });
    expect(await refused({ photoIds: [one, one] })).toMatchObject({ code: "invalid" });
    await report({ problem: "wrong_goods", number, photoIds: [one] });
  });

  test("تظهر في طلبه، وفي التذكرة، وفي قضيتها", async () => {
    const { ticket, photoIds } = await damaged();
    expect(ticket.photos.map(({ id }) => id)).toEqual(photoIds);
    const seen = await ticketSeen(support, ticket.id);
    expect(seen.photos.map(({ id }) => id)).toEqual(photoIds);
    expect(seen.opensCase).toBe(true);
    const file = await w.must<CaseDetail>(w.cookies.admin, "GET", `/api/cases/${seen.caseId}`);
    expect(file.photos.map(({ id }) => id)).toEqual(photoIds);
  });

  test("قضية في فرع آخر: يعرف رقمها ولا يفتحها، وصور تذكرته تبقى له", async () => {
    const { ticket, photoIds } = await damaged();
    const { caseId } = await ticketSeen(support, ticket.id);
    await w.owner.query("update cases set branch_id = $1, other_branch_id = null where id = $2", [
      w.mosul.id,
      caseId,
    ]);
    expect(await ticketSeen(support, ticket.id)).toMatchObject({ caseId, opensCase: false });
    expect((await ticketSeen(w.cookies.admin, ticket.id)).opensCase).toBe(true);
    expect(await seenBy(support, photoIds[0] ?? 0)).toBe(200);
    expect(await seenBy(elsewhere, photoIds[0] ?? 0)).toBe(200);
  });

  test("طلب سألناه عنه: يرد بصورة، ثم يصير قضية ومعه صورته", async () => {
    const { id } = await report({ problem: "late", number: await shipped() });
    const photoIds = [await owner.photo()];
    const said = { step: "answer", note: "هذه صورتها", photoIds };
    const answered = await owner.must<OwnTicket>("POST", `tickets/${id}/steps`, said);
    expect(answered.photos).toHaveLength(1);
    const another = { ...said, photoIds: [await owner.photo()] };
    const both = await owner.must<OwnTicket>("POST", `tickets/${id}/steps`, another);
    expect(both.photos).toHaveLength(2);
    await w.must(support, "POST", `/api/tickets/${id}/steps`, {
      ...{ step: "to_case", kind: "damaged", courierId: null, note: "وصلت مكسورة" },
    });
    const { caseId } = await ticketSeen(support, id);
    const file = await w.must<CaseDetail>(w.cookies.admin, "GET", `/api/cases/${caseId}`);
    expect(file.photos).toHaveLength(2);
  });

  test("صورة وصلت مع طلب لا تُقبل مع غيره، ولو أُرسل الطلبان معاً", async () => {
    const { photoIds } = await damaged();
    const again = problem({ number: await shipped(), photoIds });
    expect((await owner.call("POST", "tickets", again)).json()).toMatchObject({
      fields: { photoIds: expect.stringContaining("مع طلب آخر") },
    });
    const fresh = [await owner.photo(), await owner.photo()];
    const both = [await shipped(), await shipped()].map((number) =>
      problem({ number, photoIds: fresh }),
    );
    const sent = await Promise.all(both.map((body) => owner.call("POST", "tickets", body)));
    expect(sent.map(({ statusCode }) => statusCode).sort()).toEqual([200, 422]);
  });

  test("الطلب نفسه مرتين بصوره نفسها مقبول", async () => {
    const photoIds = [await owner.photo(), await owner.photo()];
    const body = problem({ number: await shipped(), photoIds });
    const first = await owner.must<OwnProblemSent>("POST", "tickets", body);
    const second = await owner.must<OwnProblemSent>("POST", "tickets", body);
    expect(second.ticket.id).toBe(first.ticket.id);
    const more = { ...body, requestId: randomUUID() };
    expect(await owner.must<OwnProblemSent>("POST", "tickets", more)).toMatchObject({
      ticket: { id: first.ticket.id },
    });
  });

  test("الملف نفسه بعد يوم في بلاغ آخر: يُقبل، ويراه موظفنا في الطلبين والقضية", async () => {
    const files = [await newPhoto(), await newPhoto()];
    const damagedWith = async () => {
      const photoIds = [await owner.photo(files[0]), await owner.photo(files[1])];
      return report({ number: await shipped(), photoIds });
    };
    const first = await damagedWith();
    await w.owner.query("update photos set created_at = created_at - interval '25 hours'");
    const second = await damagedWith();
    const twins = (photos: { alsoInTicket: number | null }[]) =>
      photos.map(({ alsoInTicket }) => alsoInTicket);
    const seen = await ticketSeen(support, second.id);
    expect(twins(seen.photos)).toEqual([first.id, first.id]);
    expect(twins((await ticketSeen(support, first.id)).photos)).toEqual([second.id, second.id]);
    const file = await w.must<CaseDetail>(w.cookies.admin, "GET", `/api/cases/${seen.caseId}`);
    expect(twins(file.photos)).toEqual([first.id, first.id]);
    expect(second.photos[0]).not.toHaveProperty("alsoInTicket");
    expect(twins((await ticketSeen(support, (await damaged()).ticket.id)).photos)).toEqual([
      null,
      null,
    ]);
  });

  test("صورة غيره، وصورة انتهت مدتها، لا تُربط", async () => {
    const number = await shipped();
    const status = async (photoIds: number[]) =>
      (await owner.call("POST", "tickets", problem({ problem: "wrong_goods", number, photoIds })))
        .statusCode;
    expect(await status([await other.photo()])).toBe(422);
    const mine = await owner.photo();
    await age(2);
    expect(await status([mine])).toBe(422);
  });
});

describe("من يفتحها", () => {
  test("فريق التاجر ودعم فرعه والإدارة. ولا يفتحها تاجر آخر ولا فرع آخر", async () => {
    const [id = 0] = (await damaged()).photoIds;
    expect(await opened(owner, id)).toBe(200);
    expect(await opened(other, id)).toBe(404);
    expect(await opened(app.device(), id)).toBe(401);
    expect(await seenBy(support, id)).toBe(200);
    expect(await seenBy(w.cookies.admin, id)).toBe(200);
    expect(await seenBy(elsewhere, id)).toBe(404);
  });

  test("من لا يعمل على التذاكر يفتح صورة القضية، ولا يفتح صورة التذكرة وحدها", async () => {
    const manager = await w.signIn(
      await w.addPerson("operations", "branch", { branchId: w.basra.id }),
    );
    const { id } = await report({ problem: "late", number: await shipped() });
    const photo = await owner.photo();
    const said = { step: "answer", note: "هذه صورتها", photoIds: [photo] };
    await owner.must("POST", `tickets/${id}/steps`, said);
    expect(await seenBy(support, photo)).toBe(200);
    expect(await seenBy(manager, photo)).toBe(404);
  });

  test("صورة لم تُربط بعد لا يفتحها إلا من أرسلها", async () => {
    const id = await owner.photo();
    expect(await opened(owner, id, "small")).toBe(200);
    expect(await seenBy(w.cookies.admin, id)).toBe(404);
  });

  test("القاعدة نفسها لا تعطي التاجر صور غيره، ولا تسمح لأحد بحذفها", async () => {
    const id = await other.photo();
    const { rows } = await w.owner.query<{ id: number }>(
      "select id from merchant_members where merchant_id = $1",
      [shop.id],
    );
    const member = { id: rows[0]?.id, merchantId: shop.id } as never;
    const seen = await w.db.asMember(member, (tx) => tx.execute(`select id from photos`));
    expect(seen.rows).toEqual([]);
    const deleting = w.db.asSystem((tx) => tx.execute(`delete from photos where id = ${id}`));
    await expect(deleting).rejects.toThrow();
  });
});

describe("مدة الحفظ", () => {
  const left = async (ids: number[]) => {
    await cleanUp();
    const { rows } = await w.owner.query(
      "select id from photos where removed_at is null and id = any($1)",
      [ids],
    );
    return rows.length;
  };

  test("ما لم يُربط يُحذف ملفه بعد ثلاثة أيام، وتبقى بصمته", async () => {
    const before = await storedFiles();
    const id = await owner.photo();
    expect((await storedFiles()).length).toBe(before.length + 2);
    expect(await left([id])).toBe(1);
    await age(3);
    expect(await left([id])).toBe(0);
    expect((await storedFiles()).length).toBe(before.length);
    expect(await opened(owner, id)).toBe(404);
    const { rows } = await w.owner.query("select hash from photos where id = $1", [id]);
    expect(rows[0].hash).toHaveLength(64);
  });

  test("ما دام الطلب أو القضية مفتوحاً لا تُحذف. ثم نصف سنة للطلب وسنتان للقضية", async () => {
    const { ticket, photoIds } = await damaged();
    await age(1000);
    expect(await left(photoIds)).toBe(2);
    const close = (table: string, ended: string, id: number, days: number) =>
      w.owner.query(
        `update ${table} set ${ended}, closed_at = now() - make_interval(days => $2) where id = $1`,
        [id, days],
      );
    const { caseId } = await ticketSeen(support, ticket.id);
    const ended = "stage = 'closed', outcome = 'company_bears'";
    await close("tickets", "status = 'closed', outcome = 'silent'", ticket.id, 181);
    expect(await left(photoIds)).toBe(2);
    await close("cases", ended, caseId ?? 0, 729);
    expect(await left(photoIds)).toBe(2);
    await close("cases", ended, caseId ?? 0, 731);
    expect(await left(photoIds)).toBe(0);
  });
});

test("الملفات موزعة على مجلدات، ولا يقرؤها غير حساب السيرفر", async () => {
  await owner.photo();
  const [file = ""] = await storedFiles();
  expect(file).toMatch(/^([0-9a-f]{2})\/\1[0-9a-f]{6}-/);
  expect((await readFile(join(tmpdir(), "dahab-test-photos", file))).length).toBeGreaterThan(0);
});
