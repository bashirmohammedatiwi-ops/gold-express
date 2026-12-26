/** متجر يرسل من نظامه: فرع يعمل، وتاجر بمفاتيحه */
import type { NewKey } from "@dahab/shared";
import { createBranchWork } from "./branch-work.ts";
import { createMerchantApp } from "./merchant-app.ts";

const OWNER = "07801111111";

export async function createApiWorld() {
  const b = await createBranchWork();
  const app = createMerchantApp(b);
  const owner = await app.join(OWNER);
  let next = 0;

  return {
    b,
    app,
    owner,
    async newKey(over: object = {}): Promise<NewKey> {
      await owner.must("POST", "owner-code");
      await b.owner.query("delete from login_throttle where key like 'code:%'");
      return owner.must<NewKey>("POST", "keys", {
        ...{ name: "المتجر", mode: "live", work: "store", powers: [], storeIds: null },
        ...{ addresses: [], code: app.codeOf(OWNER), ...over },
      });
    },
    async call<T>(
      method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
      path: string,
      payload: object | undefined,
      key: string,
      /** باسم أي تاجر، لمفتاح الشريك */
      forMerchant?: number,
    ) {
      // حد الدقيقة له اختباره، ولا يقف في طريق غيره
      await b.owner.query("delete from rate_counters");
      const res = await b.app.inject({
        ...{ method, url: `/v1/${path}` },
        headers: {
          authorization: `Bearer ${key}`,
          ...(forMerchant !== undefined && { "dahab-merchant": String(forMerchant) }),
        },
        ...(payload && { payload }),
      });
      const isJson = String(res.headers["content-type"]).startsWith("application/json");
      const body = (isJson ? res.json() : null) as T;
      return { status: res.statusCode, headers: res.headers, body, res };
    },
    /** طلب صحيح لزبون جديد في كل مرة */
    order(over: object = {}) {
      next += 1;
      return {
        reference: `ORDER-${next}`,
        phone: `0770${5_000_000 + next}`,
        ...{ province: "البصرة", address: "العشار، قرب جامع الرشيد", cod_amount: 45_000 },
        ...over,
      };
    },
  };
}
export type ApiWorld = Awaited<ReturnType<typeof createApiWorld>>;
