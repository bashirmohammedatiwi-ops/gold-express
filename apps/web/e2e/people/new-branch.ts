/** فرع جديد بفريقه وأول شحناته، بلا شاشات فتحه: تلك في branches-setup.spec.ts */
import type { BranchOpenBody, BranchOpened, Shipment } from "@dahab/shared";
import type { PlaywrightWorkerArgs } from "@playwright/test";
import { ADMIN, signedIn } from "../helpers.ts";

type Playwright = PlaywrightWorkerArgs["playwright"];
type Session = Awaited<ReturnType<typeof signedIn>>;

export const NAMES = {
  manager: "سنان ماجد الكوفي",
  supervisor: "رغد حيدر الكوفي",
  operations: "عباس فلاح الكوفي",
  accountant: "دعاء نزار الكوفي",
  courier: "كرار سعد الكوفي",
} as const;
export type Worker = keyof typeof NAMES;

export interface NewBranch {
  id: number;
  name: string;
  area: string;
  /** جلسة كل موظف، بعد أن غيّر كلمته المؤقتة */
  sessions: Record<Worker, Session>;
  courierId: string;
  /** جلبها تاجر الفرع، ولم يستلمها المخزن بعد */
  parcels: readonly [string, string, string];
}

/** لا يتكرر إذا أُعيد الملف على القاعدة نفسها */
const mark = String(Date.now()).slice(-6);
const phoneAt = (at: number) => `078${mark}${String(at).padStart(2, "0")}`;

export async function openBranch(playwright: Playwright, origin: string): Promise<NewBranch> {
  const admin = await playwright.request.newContext({
    ...{ baseURL: origin, storageState: ADMIN.session, extraHTTPHeaders: { origin } },
  });
  const send = async <T>(method: "POST" | "PATCH", path: string, data: object): Promise<T> => {
    const done = await admin.fetch(`/api${path}`, { method, data });
    if (!done.ok()) throw new Error(`${path}: ${await done.text()}`);
    return done.json();
  };
  const [{ id: regionId } = { id: null }] = (await (await admin.get("/api/regions")).json()).filter(
    ({ name }: { name: string }) => name === "إقليم الفرات الأوسط",
  );
  const phones = Object.keys(NAMES).map((_, at) => phoneAt(at));
  const [manager = "", supervisor = "", operations = "", accountant = "", courier = ""] = phones;
  const name = `فرع الجسر ${mark.slice(-3)}`;
  const area = `حي الجسر ${mark.slice(-3)}`;
  const body: BranchOpenBody = {
    ...{ code: `J${mark.slice(-4)}`, name, governorate: "najaf", regionId },
    ...{ phone: "07701112299", address: null, stage: "not_started", rulesFrom: null },
    manager: { fullName: NAMES.manager, phone: manager },
    linkCourier: { fullName: NAMES.courier, phone: courier },
    routes: [
      {
        ...{ branchId: 7, carriedBy: "courier", haulerName: null, bothWays: true, days: [] },
        ...{ costCenter: 250, costOutskirts: 250, costTrip: 0, leavesAt: "08:30", hours: 1 },
      },
    ],
    newAreas: [{ governorate: "najaf", name: area, isCenter: true }],
  };
  const { id, accounts } = await send<BranchOpened>("POST", "/branches", body);
  const passwords = new Map(accounts.map((one) => [one.phone, one.temporaryPassword]));
  for (const [role, phone] of [
    ["supervisor", supervisor],
    ["operations", operations],
    ["accountant", accountant],
  ] as const) {
    const { temporaryPassword } = await send<{ temporaryPassword: string }>("POST", "/users", {
      ...{ role, fullName: NAMES[role], phone, scope: "branch" },
      ...{ regionId: null, branchId: id, stationId: null },
    });
    passwords.set(phone, temporaryPassword);
  }
  await send("PATCH", `/branches/${id}`, { stage: "working" });

  const sessions = {} as NewBranch["sessions"];
  for (const [at, worker] of (Object.keys(NAMES) as Worker[]).entries()) {
    const phone = phones[at] ?? "";
    const password = passwords.get(phone) ?? "";
    sessions[worker] = await signedIn(playwright, origin, { phone, password });
  }

  const areas: { id: number; name: string; branchId: number }[] = await (
    await admin.get("/api/areas")
  ).json();
  const areaId = areas.find((one) => one.branchId === id)?.id;
  const merchant = await send<{ id: number }>("POST", "/merchants", {
    ...{ name: "مكتبة الجسر", phone: phoneAt(9), branchId: id },
    ...{ address: "شارع الجسر", goodsType: "كتب", allowOpen: false },
  });
  const parcel = async (at: number, codAmount: number) => {
    const { number } = await send<Shipment>("POST", "/shipments", {
      ...{ requestId: crypto.randomUUID(), merchantId: merchant.id, storeId: null },
      ...{ reference: null, recipientName: `زبون ${at}`, recipientPhone: `0770123400${at}` },
      ...{ recipientPhone2: null, governorate: "najaf", areaId, address: "قرب الجسر" },
      ...{ codAmount, declaredValue: null, pieces: 1, description: null, notes: null },
      allowOpen: false,
    });
    return number;
  };
  const parcels = [await parcel(1, 45_000), await parcel(2, 30_000), await parcel(3, 25_000)];
  const couriers: { courierId: string }[] = await (
    await admin.get(`/api/couriers?branchId=${id}`)
  ).json();
  await admin.dispose();
  return {
    ...{ id, name, area, sessions, courierId: couriers[0]?.courierId ?? "" },
    parcels: parcels as unknown as NewBranch["parcels"],
  };
}
