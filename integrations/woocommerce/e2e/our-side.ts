/** ما يحدث عندنا: صاحب الحساب ينشئ مفتاحاً، وشحنته التجريبية تتحرك */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ApiShipment, NewKey, TestStepName } from "@dahab/shared";
import { type APIRequestContext, expect, request } from "@playwright/test";

export const API = "http://localhost:4100";
/** السيرفر التجريبي يطبع الرسائل بدل إرسالها */
export const MESSAGES_FILE = resolve("test-results/messages.log");
/** تاجر له متجران. راجع apps/api/src/cli/demo/merchant-teams.ts */
const OWNER = { phone: "07821000030", password: "dahab-demo-2026" };

const lastCode = (): string | undefined =>
  readFileSync(MESSAGES_FILE, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`[message to ${OWNER.phone}]`))
    .at(-1)
    ?.slice(`[message to ${OWNER.phone}]`.length)
    .match(/\d{6}/)?.[0];

async function posted<T>(context: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await context.post(`${API}/api/merchant-app/${path}`, { data });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

export async function newTestKey(): Promise<string> {
  const phone = await request.newContext();
  await posted(phone, "auth/login", OWNER);
  await expect.poll(lastCode).toBeTruthy();
  await posted(phone, "auth/login", { ...OWNER, code: lastCode() });
  const key = { name: "متجر الواحة", mode: "test", work: "store" };
  const rest = { powers: [], storeIds: null, addresses: [] };
  return (await posted<NewKey>(phone, "keys", { ...key, ...rest })).secret;
}

/** الواجهة كما يراها هذا المفتاح */
export async function ourServer(key: string) {
  const context = await request.newContext({
    extraHTTPHeaders: { authorization: `Bearer ${key}` },
  });
  return {
    async shipment(number: string): Promise<ApiShipment> {
      return (await context.get(`${API}/v1/shipments/${number}`)).json();
    },
    async move(number: string, ...steps: TestStepName[]): Promise<void> {
      for (const step of steps) {
        const moved = await context.post(`${API}/v1/test/shipments/${number}/move`, {
          data: { step },
        });
        expect(moved.ok(), await moved.text()).toBe(true);
      }
    },
    pluginFile: async () => (await context.get(`${API}/v1/woocommerce/dahab-express.zip`)).body(),
  };
}
