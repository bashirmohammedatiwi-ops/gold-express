import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createWorld, PASSWORD, type World } from "../../../test/world.ts";
import { totpCode, totpStep } from "../../lib/crypto.ts";

let w: World;
beforeAll(async () => {
  w = await createWorld();
});
afterAll(() => w.close());

const stage = async (cookie: string) =>
  (await w.call(cookie, "GET", "/api/auth/me")).json().stage as string;

describe("الدخول", () => {
  test("بلا جلسة لا يفتح شيء", async () => {
    for (const url of ["/api/auth/me", "/api/branches", "/api/users", "/api/audit"]) {
      expect((await w.call(null, "GET", url)).statusCode).toBe(401);
    }
    expect((await w.call("fake", "GET", "/api/auth/me")).statusCode).toBe(401);
  });

  test("الرد نفسه لرقم غير مسجل ولكلمة سر خاطئة", async () => {
    const p = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    const wrong = await w.call(null, "POST", "/api/auth/login", { phone: p.phone, password: "x" });
    const unknown = await w.call(null, "POST", "/api/auth/login", {
      phone: "07999999999",
      password: "x",
    });
    expect(wrong.statusCode).toBe(401);
    expect(unknown.json()).toEqual(wrong.json());
  });

  test("كلمة السر وحدها لا تكفي للأدوار الإدارية", async () => {
    const admin = await w.addPerson("hq_admin", "company");
    const cookie = await w.passwordOnly(admin.phone);
    expect(await stage(cookie)).toBe("mfa");
    expect((await w.call(cookie, "GET", "/api/users")).statusCode).toBe(403);
    expect((await w.call(cookie, "POST", "/api/auth/mfa/setup", {})).statusCode).toBe(403);

    const code = totpCode(admin.secret, totpStep());
    expect((await w.call(cookie, "POST", "/api/auth/mfa", { code: "000000" })).statusCode).toBe(
      code === "000000" ? 200 : 422,
    );
    expect((await w.call(cookie, "POST", "/api/auth/mfa", { code })).statusCode).toBe(200);
    expect((await w.call(cookie, "GET", "/api/users")).statusCode).toBe(200);

    const second = await w.passwordOnly(admin.phone);
    expect((await w.call(second, "POST", "/api/auth/mfa", { code })).statusCode).toBe(422);
  });

  test("خمس محاولات فاشلة توقف الدخول حتى بالكلمة الصحيحة، ولو كانت متوازية", async () => {
    const p = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    const tries = await Promise.all(
      Array.from({ length: 12 }, () =>
        w.call(null, "POST", "/api/auth/login", { phone: p.phone, password: "wrong" }),
      ),
    );
    expect(tries.filter((r) => r.statusCode === 401)).toHaveLength(5);
    const right = await w.call(null, "POST", "/api/auth/login", {
      phone: p.phone,
      password: PASSWORD,
    });
    expect(right.statusCode).toBe(429);

    await w.owner.query("update login_throttle set since = now() - interval '16 minutes'");
    await w.passwordOnly(p.phone);
  });

  test("رموز التحقق محدودة المحاولات أيضاً", async () => {
    const admin = await w.addPerson("hq_admin", "company");
    const cookie = await w.passwordOnly(admin.phone);
    for (let i = 0; i < 5; i++) {
      await w.call(cookie, "POST", "/api/auth/mfa", { code: "AAAAAAAAAA" });
    }
    const code = totpCode(admin.secret, totpStep());
    expect((await w.call(cookie, "POST", "/api/auth/mfa", { code })).statusCode).toBe(429);
  });

  test("أول دخول: تغيير الكلمة المؤقتة، ثم تفعيل الخطوتين، ثم رمز احتياطي لمرة واحدة", async () => {
    const p = await w.addPerson(
      "accountant",
      "branch",
      { branchId: w.najaf.id },
      { mustChangePassword: true, mfaEnabledAt: null },
    );
    const cookie = await w.passwordOnly(p.phone);
    expect(await stage(cookie)).toBe("change_password");
    const change = (currentPassword: string, newPassword: string) =>
      w.call(cookie, "POST", "/api/auth/password", { currentPassword, newPassword });
    expect((await change("wrong", "a-new-password")).statusCode).toBe(422);
    expect((await change(PASSWORD, "short")).json().fields.newPassword).toBeTruthy();
    expect((await change(PASSWORD, PASSWORD)).statusCode).toBe(422);
    expect((await change(PASSWORD, "a-new-password")).statusCode).toBe(200);

    expect(await stage(cookie)).toBe("setup_mfa");
    expect((await w.call(cookie, "GET", "/api/branches")).statusCode).toBe(403);
    const { secret } = (await w.call(cookie, "POST", "/api/auth/mfa/setup", {})).json();
    const enabled = await w.call(cookie, "POST", "/api/auth/mfa/enable", {
      code: totpCode(secret, totpStep()),
    });
    const { recoveryCodes } = enabled.json();
    expect(recoveryCodes).toHaveLength(8);
    expect(await stage(cookie)).toBe("ready");

    const again = await w.passwordOnly(p.phone, "a-new-password");
    const useCode = (c: string) =>
      w.call(c, "POST", "/api/auth/mfa", { code: recoveryCodes[0].toLowerCase() });
    expect((await useCode(again)).statusCode).toBe(200);
    const third = await w.passwordOnly(p.phone, "a-new-password");
    expect((await useCode(third)).statusCode).toBe(422);
  });

  test("الخروج وإنهاء جهاز آخر يبطلان الجلسة", async () => {
    const p = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    const other = await w.signIn(p);
    const mine = await w.signIn(p);
    const list = (await w.call(mine, "GET", "/api/auth/sessions")).json();
    const target = list.find((s: { current: boolean }) => !s.current);
    expect((await w.call(mine, "DELETE", `/api/auth/sessions/${target.id}`)).statusCode).toBe(200);
    expect((await w.call(other, "GET", "/api/auth/me")).statusCode).toBe(401);

    const stranger = await w.signIn(
      await w.addPerson("operations", "branch", { branchId: w.najaf.id }),
    );
    const myId = list.find((s: { current: boolean }) => s.current).id;
    expect((await w.call(stranger, "DELETE", `/api/auth/sessions/${myId}`)).statusCode).toBe(404);

    await w.call(mine, "POST", "/api/auth/logout");
    expect((await w.call(mine, "GET", "/api/auth/me")).statusCode).toBe(401);
  });

  test("الجلسة المنتهية لا تعمل", async () => {
    const p = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
    const cookie = await w.signIn(p);
    await w.owner.query("update sessions set expires_at = now() where user_id = $1", [p.id]);
    expect((await w.call(cookie, "GET", "/api/auth/me")).statusCode).toBe(401);
  });

  test("طلب من موقع آخر مرفوض", async () => {
    const res = await w.app.inject({
      method: "POST",
      url: "/api/auth/login",
      headers: { origin: "https://evil.example" },
      payload: { phone: "07700000000", password: "x" },
    });
    expect(res.statusCode).toBe(403);
  });
});
