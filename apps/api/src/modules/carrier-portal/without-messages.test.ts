/** والرسائل مغلقة: كلمة مؤقتة يراها من أضافه مرة، ويبدلها صاحبها عند أول دخول */
import type { CarrierUserPass } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { startCarrier } from "../../../test/carrier.ts";
import { createCarrierPortal } from "../../../test/carrier-portal.ts";

let b: BranchWork;
let portal: ReturnType<typeof createCarrierPortal>;
let id: number;
beforeAll(async () => {
  b = await createBranchWork({ messages: "off" });
  portal = createCarrierPortal(b);
  id = await startCarrier(b, "portal");
});
afterAll(() => b.close());

const PHONE = "07821110001";
const MINE = "my-own-word-2026";

test("يدخل بالمؤقتة فيختار غيرها، ولا تعمل بعدها، ولا رمز على جهاز جديد", async () => {
  const { temporaryPassword } = await portal.invite(id, PHONE);
  const password = temporaryPassword ?? "";
  const his = portal.device();
  expect((await his.call("POST", "auth/code", { phone: PHONE })).statusCode).toBe(409);
  expect(await his.must("POST", "auth/login", { phone: PHONE, password })).toMatchObject({
    ...{ needsPassword: true, needsCode: false, codeFrom: "app", setup: null },
  });
  expect((await his.call("GET", "me")).statusCode).toBe(401);
  const same = { phone: PHONE, password, newPassword: password };
  expect((await his.call("POST", "auth/login", same)).statusCode).toBe(422);
  await his.must("POST", "auth/login", { phone: PHONE, password, newPassword: MINE });
  expect(await his.must("GET", "me")).toMatchObject({ job: "manager" });

  const other = portal.device();
  expect((await other.call("POST", "auth/login", { phone: PHONE, password })).statusCode).toBe(401);
  expect(await other.must("POST", "auth/login", { phone: PHONE, password: MINE })).toMatchObject({
    ...{ needsPassword: false, needsCode: false },
  });
  expect((await other.call("GET", "me")).statusCode).toBe(200);
});

test("كلمة جديدة من المدير تُخرجه من كل مكان، والمؤقتة التي انتهى وقتها لا تفتح", async () => {
  const boss = portal.device();
  await boss.must("POST", "auth/login", { phone: PHONE, password: MINE });
  const phone = "07821110002";
  const first = await boss.must<CarrierUserPass>("POST", "users", {
    ...{ fullName: "علي", phone, job: "worker" },
  });
  const his = portal.device();
  await his.must("POST", "auth/login", {
    ...{ phone, password: first.temporaryPassword, newPassword: MINE },
  });
  const { items } = await boss.must<{ items: { id: string; phone: string }[] }>("GET", "users");
  const userId = items.find((one) => one.phone === phone)?.id;
  const again = await boss.must<CarrierUserPass>("POST", `users/${userId}/again`);
  expect((await his.call("GET", "me")).statusCode).toBe(401);
  expect((await his.call("POST", "auth/login", { phone, password: MINE })).statusCode).toBe(401);
  await b.owner.query(
    "update carrier_users set temporary_until = now() - interval '1 minute' where phone = $1",
    [phone],
  );
  const late = await his.call("POST", "auth/login", { phone, password: again.temporaryPassword });
  expect(late.json()).toMatchObject({ code: "temporary_ended" });
});
