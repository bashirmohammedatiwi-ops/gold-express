/** بوابة شركة توصيل في الاختبار: شركة تعمل منها، ومن يدخلها من جهازه */
import type { CarrierUserPass } from "@dahab/shared";
import type { BranchWork } from "./branch-work.ts";
import { startCarrier } from "./carrier.ts";
import { createMerchantApp } from "./merchant-app.ts";
import { newPhoto } from "./photo.ts";
import { CARRIERS_ORIGIN } from "./world.ts";

const PASSWORD = "carrier-pass-2026";
type Method = "GET" | "POST";

export function createCarrierPortal(b: BranchWork, { codeOf } = createMerchantApp(b)) {
  /** متصفح واحد في يد شخص */
  const device = () => {
    const cookies: Record<string, string> = {};
    const keep = (sent: { cookies: { name: string; value: string }[] }) => {
      for (const { name, value } of sent.cookies) cookies[name] = value;
    };
    const call = async (method: Method, path: string, payload?: object) => {
      const res = await b.app.inject({
        ...{ method, url: `/api/carrier-app/${path}`, cookies },
        headers: { origin: CARRIERS_ORIGIN },
        ...(payload && { payload }),
      });
      keep(res);
      return res;
    };
    const must = async <T = unknown>(
      method: Method,
      path: string,
      payload?: object,
    ): Promise<T> => {
      const res = await call(method, path, payload);
      if (res.statusCode >= 300)
        throw new Error(`${method} ${path}: ${res.statusCode} ${res.body}`);
      return res.json() as T;
    };
    /** جسم الطلب ملف كما هو: كشف أو صورة */
    const upload = (path: string, payload: Buffer, type = "application/octet-stream") =>
      b.app.inject({
        ...{ method: "POST", url: `/api/carrier-app/${path}`, cookies, payload },
        headers: { origin: CARRIERS_ORIGIN, "content-type": type },
      });
    const photo = async (number: string, bytes?: Buffer) =>
      upload(`parcels/${number}/photos`, bytes ?? (await newPhoto()), "image/jpeg");
    const download = (path: string) =>
      b.app.inject({ method: "GET", url: `/api/exports/${path}`, cookies });
    return { cookies, call, must, upload, photo, download };
  };

  /** أول مرة: رمز إلى هاتفه ثم كلمة يختارها */
  const enter = async (phone: string) => {
    const his = device();
    await his.must("POST", "auth/code", { phone });
    await his.must("POST", "auth/password", { phone, code: codeOf(phone), password: PASSWORD });
    // حد الرسائل على العنوان، والاختبارات كلها من عنوان واحد
    await b.owner.query("delete from login_throttle where key like 'code:%'");
    return his;
  };
  const invite = (carrierId: number, phone: string, over: object = {}) =>
    b.must<CarrierUserPass>(b.cookies.admin, "POST", `/api/carriers/${carrierId}/users`, {
      ...{ fullName: `مستخدم ${phone.slice(-3)}`, phone, job: "manager", ...over },
    });
  /** شركة تعمل من بوابتها، ومديرها داخل */
  const company = async (phone: string) => {
    const id = await startCarrier(b, "portal");
    await invite(id, phone);
    return { id, phone, boss: await enter(phone) };
  };
  return { device, enter, invite, company, codeOf, PASSWORD };
}
export type CarrierDevice = ReturnType<ReturnType<typeof createCarrierPortal>["device"]>;
