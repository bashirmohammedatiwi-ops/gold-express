/** النظام يتوسع دون تعديل ما فيه: دور جديد من الشاشة، وقسم تجريبي يُشغّل لفرع واحد */
import type { OptionalModule, Role, RoleInput } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { z } from "zod";
import { users } from "../src/db/schema/index.ts";
import { allow } from "../src/http/guards.ts";
import type { Module } from "../src/http/module.ts";
import { MODULES } from "../src/modules/index.ts";
import { actorOf, createWorld, type Person, type World } from "./world.ts";

/** ما سمعه القسم التجريبي من أحداث الشحنات */
const heard: string[] = [];
const trialModule: Module = {
  name: "trial",
  optional: { label: "قسم تجريبي", about: "للاختبار", before: "لا شيء" },
  register(app, { events }) {
    events.onShipment(async (_tx, { type, after }) => {
      heard.push(`${type}:${after.originBranchId}`);
    });
    app.get(
      "/api/trial",
      {
        onRequest: allow("dashboard.use"),
        schema: { response: { 200: z.object({ heard: z.number() }) } },
      },
      async () => ({ heard: heard.length }),
    );
  },
};

let w: World;
let admin: string;
let najafCourier: Person;
let najaf: string;
let basra: string;

beforeAll(async () => {
  w = await createWorld({ modules: [...MODULES, trialModule] });
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  najaf = await w.signIn(await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }));
  najafCourier = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
  basra = await w.signIn(await w.addPerson("branch_manager", "branch", { branchId: w.basra.id }));
});
afterAll(() => w.close());

const status = async (cookie: string, method: string, url: string, body?: object) =>
  (await w.call(cookie, method, url, body)).statusCode;

describe("الأدوار بيانات تُضاف من الشاشة", () => {
  const stockKeeper: RoleInput = {
    label: "أمين مخزن",
    hint: "يستلم الشحنات ويحملها فقط.",
    scopes: ["branch"],
    permissions: ["dashboard.use", "shipments.read", "shipments.store"],
    grants: [],
    requiresMfa: false,
  };
  const create = (role: Partial<RoleInput>) =>
    w.call(admin, "POST", "/api/roles", { ...stockKeeper, ...role });

  test("دور جديد يعمل فوراً بصلاحياته فقط، في السيرفر وفي القاعدة", async () => {
    const res = await create({});
    expect(res.statusCode).toBe(201);
    const { key } = res.json() as Role;
    const person = await w.addPerson(key, "branch", { branchId: w.najaf.id });
    const cookie = await w.signIn(person);
    expect(await status(cookie, "GET", "/api/shipments")).toBe(200);
    expect(await status(cookie, "GET", "/api/users")).toBe(403);
    // لو أخطأ السيرفر في صلاحياته فالقاعدة تقرأ دوره بنفسها، ولا تسمح له بالتعديل
    const mistaken = actorOf("branch_manager", person.id, { branchId: w.najaf.id });
    const changed = await w.db.asActor({ ...mistaken, role: key }, (tx) =>
      tx
        .update(users)
        .set({ isActive: false })
        .where(eq(users.id, najafCourier.id))
        .returning({ id: users.id }),
    );
    expect(changed).toEqual([]);

    const wider = { ...stockKeeper, permissions: [...stockKeeper.permissions, "users.read"] };
    expect(await status(admin, "PUT", `/api/roles/${key}`, wider)).toBe(200);
    expect(await status(cookie, "GET", "/api/users")).toBe(200);
    const audit = (await w.call(admin, "GET", "/api/audit")).json().items;
    expect(audit[0]).toMatchObject({ action: "role.updated", entityLabel: "أمين مخزن" });
  });

  test("لا دور يصل إلى إدارة النظام، والصلاحية الحساسة تلزمها خطوتان", async () => {
    const refused = [
      { label: "مدير ثان", permissions: ["dashboard.use", "system.manage"], requiresMfa: true },
      { label: "مانح", grants: ["hq_admin"], requiresMfa: true },
      { label: "مدير بلا رمز", permissions: ["dashboard.use", "users.write"] },
      { label: "مانح لمجهول", grants: ["no_such_role"] },
    ] satisfies Partial<RoleInput>[];
    for (const role of refused) expect((await create(role)).statusCode).toBe(422);
    expect((await create({})).statusCode).toBe(409);
    expect(await status(admin, "PUT", "/api/roles/hq_admin", stockKeeper)).toBe(403);
    expect(await status(najaf, "POST", "/api/roles", { ...stockKeeper, label: "آخر" })).toBe(403);
  });

  test("صلاحية أوسع من نطاقه: تمنعه القاعدة بجواب مفهوم، لا بعطل", async () => {
    const res = await create({
      label: "مسعّر فرع",
      permissions: ["dashboard.use", "prices.read", "prices.write"],
      requiresMfa: true,
    });
    const { key } = res.json() as Role;
    const cookie = await w.signIn(await w.addPerson(key, "branch", { branchId: w.najaf.id }));
    const place = { priceListId: null, originBranchId: null, governorate: "basra", isCenter: true };
    for (const [path, body] of [
      ["/api/prices", { ...place, fee: 1000, effectiveFrom: null }],
      ["/api/prices/preview", { ...place, fee: 1000 }],
    ] as const) {
      const refused = await w.call(cookie, "POST", path, body);
      expect(refused.statusCode, path).toBe(403);
      expect(refused.json().code, path).toBe("guarded");
    }
  });

  test("النطاق المستعمل لا يُحذف من الدور", async () => {
    const res = await w.call(admin, "PUT", "/api/roles/branch_manager", {
      ...stockKeeper,
      label: "مدير فرع",
      scopes: ["region"],
    });
    expect(res.statusCode).toBe(422);
  });
});

describe("قسم اختياري لا يعرفه بقية الأقسام", () => {
  test("لا يُشغّل قبل أن يؤكد من يشغّله ما يسبقه", async () => {
    const body = { branchId: null, enabled: true };
    const refused = await w.call(admin, "PUT", "/api/modules/trial/switch", body);
    expect(refused.json().fields).toHaveProperty("isReady");
  });
  const flip = (branchId: number | null, enabled: boolean) =>
    w.call(admin, "PUT", "/api/modules/trial/switch", { branchId, enabled, isReady: enabled });
  const isOn = async (cookie: string) =>
    ((await w.call(cookie, "GET", "/api/modules")).json() as OptionalModule[]).find(
      (m) => m.name === "trial",
    )?.isOn;
  /** حدث شحنة من فرع محدد، من الطريق الذي تسلكه الشاشات */
  const createShipment = async (branchId: number) => {
    const post = async (url: string, body: object) => {
      const res = await w.call(admin, "POST", url, body);
      if (res.statusCode >= 300) throw new Error(res.body);
      return res.json();
    };
    const suffix = String(branchId).padStart(4, "0") + String(heard.length).padStart(3, "0");
    const { id: merchantId } = await post("/api/merchants", {
      name: `متجر ${suffix}`,
      phone: `0781${suffix}`,
      branchId,
      address: "",
      goodsType: "",
      allowOpen: false,
    });
    await post("/api/shipments", {
      requestId: crypto.randomUUID(),
      merchantId,
      storeId: null,
      reference: "",
      recipientName: "زبون",
      recipientPhone: "07701234567",
      recipientPhone2: null,
      governorate: "najaf",
      areaId: null,
      address: "قرب السوق الكبير",
      codAmount: 1000,
      declaredValue: null,
      pieces: 1,
      description: "",
      notes: "",
      allowOpen: false,
    });
  };

  test("مطفأ حتى يُشغّل، ثم يعمل في فرع واحد، ثم يُطفأ", async () => {
    expect(await status(najaf, "GET", "/api/trial")).toBe(404);
    expect(await isOn(najaf)).toBe(false);
    await createShipment(w.najaf.id);
    expect(heard).toEqual([]);

    expect((await flip(w.najaf.id, true)).statusCode).toBe(200);
    expect(await status(najaf, "GET", "/api/trial")).toBe(200);
    expect(await status(basra, "GET", "/api/trial")).toBe(404);
    expect(await isOn(najaf)).toBe(true);
    expect(await isOn(basra)).toBe(false);
    await w.owner.query("update merchants set phone = '0782' || right(phone, 7)");
    await w.owner.query("update merchants set name = name || ' القديم'");
    await createShipment(w.najaf.id);
    await createShipment(w.basra.id);
    expect(heard).toEqual([`create:${w.najaf.id}`]);

    expect((await flip(w.najaf.id, false)).statusCode).toBe(200);
    expect(await status(najaf, "GET", "/api/trial")).toBe(404);
  });

  test("مفتاح الفرع يغلب مفتاح الشركة", async () => {
    await flip(null, true);
    expect(await status(najaf, "GET", "/api/trial")).toBe(404);
    expect(await status(basra, "GET", "/api/trial")).toBe(200);
    expect(await status(admin, "GET", "/api/trial")).toBe(200);
  });

  test("المفاتيح بيد الإدارة العامة وحدها", async () => {
    const body = { branchId: w.najaf.id, enabled: true };
    expect(await status(najaf, "PUT", "/api/modules/trial/switch", body)).toBe(403);
    expect(await status(admin, "PUT", "/api/modules/unknown/switch", body)).toBe(404);
  });
});
