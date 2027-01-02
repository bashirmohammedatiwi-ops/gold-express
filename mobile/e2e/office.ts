/** زميل المندوب أو التاجر على شاشة المكتب: يفعل ما ينتظره الهاتف، بلا متصفح ثانٍ */
import { readFileSync } from "node:fs";
import {
  type CashClosing,
  type CourierAppDay,
  type CourierDay,
  type CourierReport,
  type Handover,
  notesOf,
  type Pickup,
  type ValueCheck,
} from "@dahab/shared";
import { type APIRequestContext, expect, request } from "@playwright/test";
import { authenticatorCode } from "../../apps/web/e2e/totp.ts";
import { MESSAGES_FILE, PASSWORD } from "./phone.ts";

export const API = process.env.API ?? "http://localhost:4100/api";
const SUPPORT = "07700000010";
const SUPERVISOR = "07700000009";
const CASHIER = "07700000007";
const MANAGER = "07700000003";
const OTHER_COURIER = "07790009001";
const NAJAF = 7;

export class Desk {
  readonly #request: APIRequestContext;
  constructor(context: APIRequestContext) {
    this.#request = context;
  }

  static async of(phone: string): Promise<Desk> {
    const desk = new Desk(await request.newContext());
    await desk.post("/auth/login", { phone, password: PASSWORD });
    return desk;
  }

  static readonly #entered = new Map<string, Promise<Desk>>();

  /** المدير ومن يعدّ النقد يدخلان برمز أيضاً، مرة واحدة لكل الملفات */
  static withCode(phone: string): Promise<Desk> {
    const desk = Desk.#entered.get(phone) ?? Desk.#withCode(phone);
    Desk.#entered.set(phone, desk);
    return desk;
  }
  static async #withCode(phone: string): Promise<Desk> {
    const desk = await Desk.of(phone);
    await desk.#setUpCode();
    return desk;
  }

  /** موظف وُظّف الآن: يغيّر كلمته المؤقتة، ويفعّل رمزه إذا لزمه */
  static async hired(phone: string, temporary: string): Promise<Desk> {
    const desk = new Desk(await request.newContext());
    const stage = async () => (await desk.get<{ stage: string }>("/auth/me")).stage;
    await desk.post("/auth/login", { phone, password: temporary });
    if ((await stage()) === "change_password") {
      await desk.post("/auth/password", { currentPassword: temporary, newPassword: PASSWORD });
    }
    if ((await stage()) === "setup_mfa") await desk.#setUpCode();
    return desk;
  }

  async #setUpCode(): Promise<void> {
    const { secret } = await this.post<{ secret: string }>("/auth/mfa/setup", {
      password: PASSWORD,
    });
    await this.post("/auth/mfa/enable", { code: authenticatorCode(secret) });
  }

  async put(path: string, data: object): Promise<void> {
    const response = await this.#request.put(`${API}${path}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
  }
  async sendFile(path: string, lines: string[]): Promise<void> {
    const response = await this.#request.put(`${API}${path}?name=old.csv`, {
      headers: { "content-type": "application/octet-stream" },
      data: Buffer.from(lines.join("\n")),
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  async post<T>(path: string, data: object): Promise<T> {
    const response = await this.#request.post(`${API}${path}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  }
  async sendImage(path: string, image: Buffer): Promise<void> {
    const response = await this.#request.post(`${API}${path}`, {
      headers: { "content-type": "image/jpeg" },
      data: image,
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  async sendPhoto(id: string, number: string): Promise<void> {
    const response = await this.#request.put(`${API}/courier-app/photos/${id}`, {
      params: { number, takenAt: new Date().toISOString() },
      headers: { "content-type": "image/jpeg" },
      data: readFileSync(new URL("photos/box.jpg", import.meta.url)),
    });
    expect(response.ok(), await response.text()).toBe(true);
  }
  async get<T>(path: string): Promise<T> {
    const response = await this.#request.get(`${API}${path}`);
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
  }
}

/** تقرأ المتابعة طلب المندوب لصاحب المتجر، فيقول لها الرمز الذي وصله */
export async function merchantAgrees(number: string): Promise<void> {
  const support = await Desk.of(SUPPORT);
  const { items } = await support.get<{ items: { id: number }[] }>(`/shipments/${number}/amounts`);
  const id = items[0]?.id;
  await support.post(`/amounts/${id}/code`, {});
  const code = readFileSync(MESSAGES_FILE, "utf8")
    .match(/\d{6}(?= رمز موافقتك)/g)
    ?.at(-1);
  await support.post(`/amounts/${id}/confirm`, { code });
}

/** يغيّر التاجر عنوانها في مكالمة، والشحنة مع المندوب */
export async function addressChanges(number: string, address: string): Promise<void> {
  const support = await Desk.of(SUPPORT);
  await support.post(`/shipments/${number}/changes`, {
    ...{ requestId: crypto.randomUUID(), asker: "merchant", kind: "address", value: address },
    reason: null,
  });
}

/** اتصل المندوب بلا إنترنت: تطلب المتابعة عنه، ويوافق التاجر، وتقرأ له الرمز */
export async function approvalByPhone(number: string, amount: number): Promise<string> {
  const support = await Desk.of(SUPPORT);
  await support.post(`/shipments/${number}/amounts`, {
    ...{ requestId: crypto.randomUUID(), amount, reason: "cannot_pay", note: null },
  });
  await merchantAgrees(number);
  return (await support.post<{ code: string }>(`/shipments/${number}/amounts/approval-code`, {}))
    .code;
}

/** المشرف يستلم ما يعود، ثم يعدّ ما بقي أمامه ويؤكده */
export async function supervisorCloses(courierId: string): Promise<void> {
  const supervisor = await Desk.of(SUPERVISOR);
  const day = () => supervisor.get<CourierDay>(`/couriers/${courierId}/day`);
  const back = { kind: "back", branchId: NAJAF, courierId };
  const session = await supervisor.post<{ id: number }>("/scan-sessions", back);
  for (const { number, needs } of (await day()).held) {
    if (needs !== "return") continue;
    const scan = { requestId: crypto.randomUUID(), code: number };
    await supervisor.post(`/scan-sessions/${session.id}/scans`, scan);
  }
  const kept = (await day()).held.filter(({ isShown, isKept }) => isShown || isKept).length;
  await supervisor.post(`/couriers/${courierId}/day/close`, { note: null, kept });
}

/** يضع المشرف مندوباً تحت آخر، فنقده عليه من التسليم القادم */
export async function worksUnder(helper: string, main: string): Promise<void> {
  const supervisor = await Desk.of(SUPERVISOR);
  const idOf = async (phone: string) =>
    (await (await Desk.of(phone)).get<{ user: { id: string } }>("/auth/me")).user.id;
  await supervisor.put(`/couriers/${await idOf(helper)}/main`, {
    mainCourierId: await idOf(main),
  });
}

/** تصل صورة الغالية المدير، فيوافق أن يأخذها المندوب */
export async function managerApproves(number: string): Promise<void> {
  const manager = await Desk.withCode(MANAGER);
  const check = async () =>
    (await manager.get<ValueCheck[]>("/pickup-checks")).find((one) => one.number === number);
  await expect.poll(async () => (await check())?.photo, { timeout: 20_000 }).toBeTruthy();
  await manager.post(`/pickup-checks/${(await check())?.id}`, {
    agrees: true,
    value: (await check())?.value,
  });
}

/** يرى المشرف بلاغه وموقعه على شاشته، ويرد عليه */
export async function supervisorAnswers(courierName: string, answer: string): Promise<void> {
  const supervisor = await Desk.of(SUPERVISOR);
  const mine = async () =>
    (await supervisor.get<CourierReport[]>(`/courier-reports?branchId=${NAJAF}`)).find(
      (one) => one.courierName === courierName,
    );
  await expect.poll(async () => (await mine())?.lat, { timeout: 20_000 }).toBeCloseTo(32.02);
  await supervisor.post(`/courier-reports/${(await mine())?.id}/answer`, { answer });
}

/** مندوب وصل المتجر الذي طلبه من تطبيقه، ومسح واحدة ورأى تغليفها ضعيفاً */
export async function courierDoubtsPacking() {
  const supervisor = await Desk.of(SUPERVISOR);
  const { items } = await supervisor.get<{ items: Pickup[] }>("/pickups?view=open");
  const asked = items.find(({ storeId }) => storeId !== null);
  if (!asked) throw new Error("no pickup asked from a store");
  const { merchantId, storeId } = asked;
  const courier = await Desk.of(OTHER_COURIER);
  const { id } = await courier.post<{ id: number }>("/handovers", { merchantId, storeId });
  const [first] = (await courier.get<Handover>(`/handovers/${id}`)).left;
  if (!first) throw new Error("nothing is ready in the store");
  const { number } = first;
  const scan = () => courier.post<Handover>(`/handovers/${id}/items`, { code: number });
  await scan();
  const photoId = crypto.randomUUID();
  await courier.post(`/handovers/${id}/packing`, { number, photoId });
  await courier.sendPhoto(photoId, number);
  return { name: first.recipientName ?? number, scanAgain: scan };
}

/** ما جاء به المندوب من تاجر يدخل المخزن */
export async function storeReceives(numbers: string[]): Promise<void> {
  const supervisor = await Desk.of(SUPERVISOR);
  for (const number of numbers) {
    const entry = { requestId: crypto.randomUUID(), operation: "warehouse_in" };
    await supervisor.post(`/shipments/${number}/operations`, entry);
  }
}

/** المحاسب يعدّ أقل مما على المندوب */
export async function cashierCountsShort(courierId: string, due: number, short: number) {
  const cashier = await Desk.withCode(CASHIER);
  const path = `/couriers/${courierId}/cash-counts`;
  return cashier.post<CashClosing>(path, { notes: notesOf(due - short) });
}

/** تاجر ومندوب لرحلة طلب واحد: لا طلب قديم عندهما، فكل رقم على الشاشة من هذه الرحلة */
export async function newShopAndCourier(shop: { name: string; phone: string }) {
  const manager = await Desk.withCode(MANAGER);
  const { id: merchantId } = await manager.post<{ id: number }>("/merchants", {
    ...{ ...shop, branchId: NAJAF, address: "شارع المدينة", goodsType: "عطور" },
    allowOpen: false,
  });
  const phone = `0774${String(Date.now()).slice(-7)}`;
  const { user, temporaryPassword } = await manager.post<{
    user: { id: string };
    temporaryPassword: string;
  }>("/users", {
    ...{ role: "courier", fullName: "حيدر كاظم", phone, scope: "branch" },
    ...{ regionId: null, branchId: NAJAF, stationId: null },
  });
  return { merchantId, courierId: user.id, courier: await Desk.hired(phone, temporaryPassword) };
}
type Trip = Awaited<ReturnType<typeof newShopAndCourier>>;

/** المندوب عند باب المتجر: يمسح كل ما فيه، ثم ينتظر كلمة التاجر */
export async function countsAtDoor({ courier, merchantId }: Trip, storeId: number | null) {
  const { id } = await courier.post<{ id: number }>("/handovers", { merchantId, storeId });
  const { left } = await courier.get<Handover>(`/handovers/${id}`);
  for (const { number } of left) await courier.post(`/handovers/${id}/items`, { code: number });
  await courier.post(`/handovers/${id}/send`, {});
  return left.length;
}

/** من المخزن إلى يد المندوب، وقد وافق على ما خرج معه */
export async function goesOut({ courier, courierId }: Trip, numbers: string[], amount: number) {
  const supervisor = await Desk.of(SUPERVISOR);
  for (const number of numbers) {
    const out = { requestId: crypto.randomUUID(), operation: "go_out", courierId };
    await supervisor.post(`/shipments/${number}/operations`, out);
  }
  await courier.post(`/couriers/${courierId}/day/accept`, { count: numbers.length, amount });
}

/** وصلت زبائنها، وعدّ المحاسب نقد المندوب كاملاً، فصار مال التاجر في الفرع */
export async function arrivesAndIsCounted({ courier, courierId }: Trip, numbers: string[]) {
  for (const number of numbers) {
    const arrival = { requestId: crypto.randomUUID(), operation: "deliver" };
    await courier.post(`/shipments/${number}/operations`, arrival);
  }
  const { cash, commission } = await courier.get<CourierAppDay>("/courier-app/day");
  await supervisorCloses(courierId);
  await cashierCountsShort(courierId, cash - commission, 0);
}

/** الفرع يراجع ما طلبه التاجر ويوافق، ثم يسلّمه المحاسب بيده */
export async function branchPays({ merchantId }: Trip, receiverName: string) {
  const cashier = await Desk.withCode(CASHIER);
  const { items } = await cashier.get<{ items: { id: number }[] }>(
    `/payouts?merchantId=${merchantId}`,
  );
  const path = `/payouts/${items[0]?.id}`;
  return {
    approves: async () => {
      await cashier.post(`${path}/review`, {});
      await (await Desk.withCode(MANAGER)).post(`${path}/approve`, {});
    },
    handsOver: () => cashier.post(`${path}/hand-over`, { receiverName }),
  };
}
