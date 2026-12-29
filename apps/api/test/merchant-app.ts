import type { Photo } from "@dahab/shared";
import { vi } from "vitest";
import { newPhoto } from "./photo.ts";
import type { World } from "./world.ts";

/** تطبيق التاجر في الاختبار: هواتف تستلم رسائلها، وأجهزة تحفظ كوكيها */
export function createMerchantApp(w: World) {
  const received = new Map<string, string>();
  vi.spyOn(console, "info").mockImplementation((line: string) => {
    const [, phone, text] = /^\[message to (\d+)\] (.*)$/.exec(line) ?? [];
    if (phone && text) received.set(phone, text);
  });
  const codeOf = (phone: string): string => {
    const code = /\d{6}/.exec(received.get(phone) ?? "")?.[0];
    if (!code) throw new Error(`no code reached ${phone}`);
    received.delete(phone);
    return code;
  };

  /** جهاز واحد في يد شخص */
  const device = () => {
    const cookies: Record<string, string> = {};
    const call = async (
      method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
      path: string,
      payload?: object,
    ) => {
      const res = await w.app.inject({
        method,
        url: `/api/merchant-app/${path}`,
        cookies,
        ...(payload ? { payload } : {}),
      });
      for (const { name, value } of res.cookies) cookies[name] = value;
      return res;
    };
    const must = async <T>(...[method, path, payload]: Parameters<typeof call>): Promise<T> => {
      const res = await call(method, path, payload);
      if (res.statusCode >= 300) throw new Error(`${method} ${path}: ${res.body}`);
      return res.json() as T;
    };
    /** يرفع صورة جديدة، ويعيد رقمها */
    const photo = async (bytes?: Buffer): Promise<number> => {
      const res = await w.app.inject({
        ...{ method: "POST", url: "/api/merchant-app/photos", cookies },
        ...{ payload: bytes ?? (await newPhoto()), headers: { "content-type": "image/jpeg" } },
      });
      if (res.statusCode !== 200) throw new Error(`photo: ${res.body}`);
      return (res.json() as Photo).id;
    };
    return { cookies, call, must, photo };
  };

  const PASSWORD = "merchant-pass-2026";
  /** يثبت هاتفه ويختار كلمة سره، ثم يقبل أول دعوة تنتظره */
  const join = async (phone: string) => {
    const his = device();
    await his.must("POST", "auth/code", { phone });
    await his.must("POST", "auth/password", { phone, code: codeOf(phone), password: PASSWORD });
    const { invites } = await his.must<{ invites: { memberId: number }[] }>("GET", "me");
    const [first] = invites;
    if (first) await his.must("POST", "invites/accept", { memberId: first.memberId });
    // حد الرسائل على العنوان، والاختبارات كلها من عنوان واحد
    await w.owner.query("delete from login_throttle where key like 'code:%'");
    return his;
  };
  return { received, codeOf, device, join, PASSWORD };
}
export type Device = ReturnType<ReturnType<typeof createMerchantApp>["device"]>;
