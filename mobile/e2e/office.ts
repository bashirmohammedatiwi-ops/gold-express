/** زميل المندوب أو التاجر على شاشة المكتب: يفعل ما ينتظره الهاتف، بلا متصفح ثانٍ */
import { readFileSync } from "node:fs";
import { type CashClosing, type CourierDay, notesOf } from "@dahab/shared";
import { type APIRequestContext, expect, request } from "@playwright/test";
import { authenticatorCode } from "../../apps/web/e2e/totp.ts";
import { MESSAGES_FILE, PASSWORD } from "./phone.ts";

const API = "http://localhost:4100/api";
const SUPPORT = "07700000010";
const SUPERVISOR = "07700000009";
const CASHIER = "07700000007";
const NAJAF = 7;

class Desk {
  readonly #request: APIRequestContext;
  constructor(context: APIRequestContext) {
    this.#request = context;
  }

  static async of(phone: string): Promise<Desk> {
    const desk = new Desk(await request.newContext());
    await desk.post("/auth/login", { phone, password: PASSWORD });
    return desk;
  }

  /** من يعدّ النقد يدخل برمز أيضاً */
  static async withCode(phone: string): Promise<Desk> {
    const desk = await Desk.of(phone);
    const { secret } = await desk.post<{ secret: string }>("/auth/mfa/setup", {
      password: PASSWORD,
    });
    await desk.post("/auth/mfa/enable", { code: authenticatorCode(secret) });
    return desk;
  }

  async post<T>(path: string, data: object): Promise<T> {
    const response = await this.#request.post(`${API}${path}`, { data });
    expect(response.ok(), await response.text()).toBe(true);
    return response.json();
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

/** ما جاء به المندوب من تاجر يدخل المخزن */
export async function storeReceives(numbers: string[]): Promise<void> {
  const supervisor = await Desk.of(SUPERVISOR);
  for (const number of numbers) {
    const entry = { requestId: crypto.randomUUID(), operation: "warehouse_in" };
    await supervisor.post(`/shipments/${number}/operations`, entry);
  }
}

/** المحاسب يعدّ أقل مما على المندوب */
export async function cashierCountsShort(courierId: string, cash: number, short: number) {
  const cashier = await Desk.withCode(CASHIER);
  const path = `/couriers/${courierId}/cash-counts`;
  return cashier.post<CashClosing>(path, { notes: notesOf(cash - short) });
}
