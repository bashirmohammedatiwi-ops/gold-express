/** الرسائل مغلقة: هاتف جديد لمندوب لا يفتح شيئاً قبل أن يوافق مديره */
import type { BranchAlert, DeviceRequest, OwnDevice } from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { PASSWORD } from "../../../test/world.ts";
import { totpCode, totpStep } from "../../lib/crypto.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork({ messages: "off" });
});
afterAll(() => w.close());

const PHONE = "Mozilla/5.0 (Linux; Android 15) Chrome/140.0";
const hire = (role: string) =>
  w.addPerson(role, "branch", { branchId: w.basra.id }, { mfaEnabledAt: null });
const newCourier = () => hire("courier");

/** هاتف يحفظ ما يعطيه السيرفر، كما يفعل التطبيق */
function phoneOf(number: string) {
  const cookies: Record<string, string> = {};
  const call = async (method: "GET" | "POST", path: string, body?: object) => {
    const response = await w.app.inject({
      ...{ method, url: `/api${path}`, cookies, ...(body && { payload: body }) },
      headers: { origin: w.config.WEB_ORIGIN, "user-agent": PHONE },
    });
    for (const { name, value } of response.cookies) cookies[name] = value;
    return response;
  };
  return {
    call,
    enter: (password = PASSWORD) => call("POST", "/auth/login", { phone: number, password }),
    stage: async () => (await call("GET", "/auth/me")).json().stage as string,
  };
}
const nameOf = ({ phone }: { phone: string }) => `courier ${phone}`;
const waiting = (cookie = w.cookies.manager, query = "") =>
  w.must<DeviceRequest[]>(cookie, "GET", `/api/device-requests${query}`);
const decide = (id: string | undefined, approve: boolean, cookie = w.cookies.manager) =>
  w.call(cookie, "POST", `/api/device-requests/${id}/decision`, { approve });
const requestOf = async (courierId: string) =>
  (await waiting(undefined, `?courierId=${courierId}`))[0];

describe("هاتف المندوب الجديد", () => {
  test("ينتظر، فيوافق مديره، فيعمل منه ولا يُسأل ثانية", async () => {
    const courier = await newCourier();
    const phone = phoneOf(courier.phone);
    expect((await phone.enter()).statusCode).toBe(200);
    expect(await phone.stage()).toBe("device");
    expect((await phone.call("GET", "/courier-app/day")).json()).toMatchObject({ code: "stage" });
    const change = { currentPassword: PASSWORD, newPassword: "another-word-2026" };
    expect((await phone.call("POST", "/auth/password", change)).statusCode).toBe(403);
    const own = (await phone.call("GET", "/auth/device")).json<OwnDevice>();
    expect(own).toMatchObject({ branchName: w.basra.name, managerName: expect.any(String) });

    const request = await requestOf(courier.id);
    expect(request).toMatchObject({
      courierName: nameOf(courier),
      userAgent: PHONE,
      before: null,
    });
    const alerts = await w.must<BranchAlert[]>(
      w.cookies.manager,
      "GET",
      `/api/branch-alerts?branchId=${w.basra.id}`,
    );
    expect(alerts.find(({ kind }) => kind === "new_devices")?.first).toContainEqual({
      id: request?.id,
      label: nameOf(courier),
    });
    const storeAlerts = await w.must<BranchAlert[]>(
      w.cookies.store,
      "GET",
      `/api/branch-alerts?branchId=${w.basra.id}`,
    );
    expect(storeAlerts.some(({ kind }) => kind === "new_devices")).toBe(false);
    expect((await decide(request?.id, true)).statusCode).toBe(200);
    expect(await phone.stage()).toBe("ready");
    expect(await requestOf(courier.id)).toBeUndefined();
    expect((await decide(request?.id, false)).json()).toMatchObject({ code: "decided" });

    await phone.call("POST", "/auth/logout");
    await phone.enter();
    expect(await phone.stage()).toBe("ready");

    const second = phoneOf(courier.phone);
    await second.enter();
    expect(await second.stage()).toBe("device");
    expect((await requestOf(courier.id))?.before).toMatchObject({ userAgent: PHONE });
    expect(await phone.stage()).toBe("ready");
  });

  test("رُفض: لا يدخل منه بالكلمة نفسها، وتفتحه كلمة جديدة بعد موافقة جديدة", async () => {
    const courier = await newCourier();
    const phone = phoneOf(courier.phone);
    await phone.enter();
    await decide((await requestOf(courier.id))?.id, false);
    expect(await phone.stage()).toBe("device_refused");
    await phone.enter();
    expect(await phone.stage()).toBe("device_refused");
    expect(await requestOf(courier.id)).toBeUndefined();

    const { temporaryPassword } = await w.must<{ temporaryPassword: string }>(
      w.cookies.manager,
      "POST",
      `/api/users/${courier.id}/reset-password`,
    );
    await phone.enter(temporaryPassword);
    expect(await phone.stage()).toBe("device");
    await decide((await requestOf(courier.id))?.id, true);
    expect(await phone.stage()).toBe("change_password");
  });

  test("كلمة تبدلت وهاتف ينتظر: لا يعود في قائمة المدير ولا يُوافق عليه", async () => {
    const courier = await newCourier();
    await phoneOf(courier.phone).enter();
    const request = await requestOf(courier.id);
    await w.must(w.cookies.manager, "POST", `/api/users/${courier.id}/reset-password`);
    expect(await requestOf(courier.id)).toBeUndefined();
    expect((await decide(request?.id, true)).statusCode).toBe(409);
  });

  test("هاتف يتناوب عليه مندوبان: لكل منهما موافقة واحدة", async () => {
    const [first, second] = [await newCourier(), await newCourier()];
    const phone = phoneOf(first.phone);
    const login = (who: { phone: string }) =>
      phone.call("POST", "/auth/login", { phone: who.phone, password: PASSWORD });
    for (const who of [first, second]) {
      await login(who);
      await decide((await requestOf(who.id))?.id, true);
    }
    for (const who of [first, second, first]) {
      await login(who);
      expect(await phone.stage()).toBe("ready");
    }
  });

  test("من أُوقف حسابه يخرج من قائمة المدير", async () => {
    const courier = await newCourier();
    await phoneOf(courier.phone).enter();
    await w.owner.query("update users set is_active = false where id = $1", [courier.id]);
    expect(await requestOf(courier.id)).toBeUndefined();
  });

  test("موافقة وكلمة جديدة في اللحظة نفسها: لا يتعطل أحدهما", async () => {
    for (let round = 0; round < 5; round++) {
      const courier = await newCourier();
      await phoneOf(courier.phone).enter();
      const id = (await requestOf(courier.id))?.id;
      const [decided, reset] = await Promise.all([
        decide(id, true),
        w.call(w.cookies.manager, "POST", `/api/users/${courier.id}/reset-password`),
      ]);
      expect([200, 409]).toContain(decided.statusCode);
      expect(reset.statusCode).toBe(200);
    }
  });

  test("لا يقرر إلا من يدير حسابه، ولا يراه غيره", async () => {
    const courier = await newCourier();
    await phoneOf(courier.phone).enter();
    const id = (await requestOf(courier.id))?.id;
    const supervisor = await hire("supervisor");
    const his = await w.passwordOnly(supervisor.phone);
    expect((await w.call(his, "GET", "/api/device-requests")).statusCode).toBe(403);
    expect((await decide(id, true, his)).statusCode).toBe(403);
    const other = await w.signIn(
      await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
    );
    expect(await waiting(other)).toEqual([]);
    expect((await decide(id, true, other)).statusCode).toBe(404);
  });

  test("من يعرف الكلمة لا يملأ قائمة المدير", async () => {
    const courier = await newCourier();
    const codes = [];
    for (let at = 0; at < 6; at++) codes.push((await phoneOf(courier.phone).enter()).statusCode);
    expect(codes).toEqual([200, 200, 200, 200, 200, 409]);
  });

  test("من يكتب رمزاً من تطبيق المصادقة لا ينتظر مديره", async () => {
    const courier = await w.addPerson("courier", "branch", { branchId: w.basra.id });
    const phone = phoneOf(courier.phone);
    await phone.enter();
    expect(await phone.stage()).toBe("mfa");
    const code = totpCode(courier.secret, totpStep());
    expect((await phone.call("POST", "/auth/mfa", { code })).statusCode).toBe(200);
    expect(await phone.stage()).toBe("ready");
  });

  test("غير المندوب يدخل كما كان", async () => {
    const packer = await hire("operations");
    const phone = phoneOf(packer.phone);
    await phone.enter();
    expect(await phone.stage()).toBe("ready");
  });
});
