/** بضاعة صارت للشركة: كيف تصل المخزن، ومن يقرر فيها. لاختبارات البيع والإتلاف */
import type { CompanyGoods, CompanyGoodsFile, CompanyGoodsList, GoodsView } from "@dahab/shared";
import type { BranchWork } from "./branch-work.ts";
import { newPhoto } from "./photo.ts";

export const BUYER = { buyerName: "حسن علي", buyerPhone: "07809998877" };

export async function createGoodsWork(b: BranchWork) {
  const office = async () => b.signIn(await b.addPerson("hq_admin", "company"));
  const [judge, judge2] = [await office(), await office()];
  const support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.basra.id }));
  const cashierPerson = await b.addPerson("accountant", "branch", { branchId: b.basra.id });
  const cashier = await b.signIn(cashierPerson);
  const { admin, store } = b.cookies;

  const list = async (view: GoodsView, cookie = admin, query = "") =>
    (await b.must<CompanyGoodsList>(cookie, "GET", `/api/company-goods?view=${view}${query}`))
      .items;
  const find = async (number: string): Promise<CompanyGoods> => {
    for (const view of ["stored", "deciding", "doing", "awaited", "done"] as const) {
      const one = (await list(view)).find((goods) => goods.number === number);
      if (one) return one;
    }
    throw new Error(`no goods of ${number}`);
  };
  const read = async (number: string, cookie = admin) =>
    b.must<CompanyGoodsFile>(cookie, "GET", `/api/company-goods/${(await find(number)).id}`);

  const step = async (cookie: string, number: string, name: string, over: object = {}) =>
    b.call(cookie, "POST", `/api/company-goods/${(await find(number)).id}/steps`, {
      ...{ step: name, note: "سبب مكتوب", ...over },
    });
  const mustStep = async (...args: Parameters<typeof step>) => {
    const res = await step(...args);
    if (res.statusCode !== 200) throw new Error(`${args[2]}: ${res.body}`);
  };
  const photograph = async (number: string, query = "", photo?: Buffer, cookie = store) =>
    b.app.inject({
      method: "POST",
      url: `/api/company-goods/${(await find(number)).id}/photos${query}`,
      cookies: { dahab_session: cookie },
      headers: { "content-type": "image/jpeg" },
      payload: photo ?? (await newPhoto()),
    });
  const propose = async (number: string, over: object = {}, cookie = support) =>
    b.call(cookie, "POST", `/api/company-goods/${(await find(number)).id}/decisions`, {
      ...{ action: "sell", note: "كسر في الغلاف", isIntact: false, isPerishable: false },
      ...{ quotes: [20_000, 22_000, 24_000], price: 12_000, ...over },
    });
  /** انتهت مدة اعتراض تاجرها */
  const settle = (number: string) =>
    b.owner.query(
      `update company_goods set free_at = now() - interval '1 minute'
       where shipment_id = (select id from shipments where number = $1)`,
      [number],
    );
  /** مصوّرة وعليها قرار وافقت عليه الإدارة */
  const decided = async (number: string, over: object = {}): Promise<void> => {
    await settle(number);
    await photograph(number);
    const res = await propose(number, over);
    if (res.statusCode !== 200) throw new Error(`propose: ${res.body}`);
    await mustStep(judge, number, "approve");
  };
  const sell = (number: string, amount: number, over: object = {}, cookie = cashier) =>
    step(cookie, number, "sell", { ...BUYER, amount, ...over });
  const sold = async (number: string, amount: number): Promise<void> => {
    await decided(number, { price: amount });
    const res = await sell(number, amount);
    if (res.statusCode !== 200) throw new Error(`sell: ${res.body}`);
  };
  return {
    ...{ judge, judge2, support, cashier, cashierPerson },
    ...{ list, find, read, step, mustStep, photograph, propose, settle, decided, sell, sold },
  };
}
export type GoodsWork = Awaited<ReturnType<typeof createGoodsWork>>;
