import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_ROLES,
  type HandoverList,
  type Scan,
  type ScanResult,
  type Scope,
  type Shipment,
} from "@dahab/shared";
import type { InjectOptions } from "fastify";
import { Client } from "pg";
import { buildApp } from "../src/app.ts";
import { Db } from "../src/db/client.ts";
import { branches, regions, users } from "../src/db/schema/index.ts";
import type { Module } from "../src/http/module.ts";
import type { Actor } from "../src/lib/actor.ts";
import {
  encryptSecret,
  hashPassword,
  newTotpSecret,
  totpCode,
  totpStep,
} from "../src/lib/crypto.ts";
import { startOwnership } from "../src/lib/parties.ts";
import { createSecrets } from "../src/modules/auth/secrets.ts";
import { APP_URL, OWNER_URL } from "./env.ts";

export const PASSWORD = "correct-horse-battery";
const KEY = Buffer.alloc(32, 7);
export const ORIGIN = "http://localhost:3000";
export const MERCHANT_ORIGIN = "http://localhost:3200";
export const PORTAL_ORIGIN = "http://portal.localhost:3000";
export const CARRIERS_ORIGIN = "http://carriers.localhost:3000";
export const COURIER_ORIGIN = "http://localhost:3400";

export interface Person {
  id: string;
  phone: string;
  secret: string;
}

/** مستخدم يخاطب القاعدة مباشرة، بصلاحيات دوره كما تبدأ بها الشركة */
export function actorOf(role: string, id: string, place: Partial<Actor>): Actor {
  const definition = DEFAULT_ROLES.find(({ key }) => key === role);
  if (!definition) throw new Error(`unknown role ${role}`);
  return {
    id,
    fullName: "x",
    role,
    permissions: definition.permissions,
    grants: definition.grants,
    scope: "branch",
    regionId: null,
    branchId: null,
    branchRegionId: null,
    stationId: null,
    ...place,
  };
}

interface WorldOptions {
  modules?: readonly Module[];
  /** off: لا تصل الهواتف رسائل، فالرمز من تطبيق المصادقة */
  messages?: "print" | "off";
  /** off: تطبيقا الهاتف بلا أي رمز */
  signInCodes?: "on" | "off";
}
/** شركة صغيرة: إقليمان وثلاثة فروع، ومستخدم لكل دور نحتاجه */
export async function createWorld({
  modules,
  messages = "print",
  signInCodes = "on",
}: WorldOptions = {}) {
  const filesDir = join(tmpdir(), "dahab-test-files");
  const photosDir = join(tmpdir(), "dahab-test-photos");
  const config = {
    NODE_ENV: "test" as const,
    APP_OLDEST: 1,
    APP_NEWEST: 1,
    DATABASE_URL: APP_URL,
    SECRETS_KEYS: [KEY] as [Buffer],
    WEB_ORIGIN: ORIGIN,
    MERCHANT_ORIGIN,
    PORTAL_ORIGIN,
    CARRIERS_ORIGIN,
    COURIER_ORIGIN,
    PORT: 0,
    DB_POOL_SIZE: 20,
    HOST: "127.0.0.1",
    TRUST_PROXY: "",
    WEBHOOKS_LOCAL: true,
    TRAINING: false,
    FILES_DIR: filesDir,
    PHOTOS_DIR: photosDir,
    BUCKET_REGION: "auto",
    MESSAGES: messages,
    SIGN_IN_CODES: signInCodes,
    PUSH: "off" as const,
    BACKGROUND: true,
    ASSISTANT: "rehearsal" as const,
  };
  const app = await buildApp(config, modules);
  // ما يعمل وحده كل مدة يشغّله الاختبار بـ runNow، فلا يسبقه موعده في منتصف خطوة
  await app.background.stop();
  const db = new Db(APP_URL);
  const owner = new Client({ connectionString: OWNER_URL });
  await owner.connect();
  const protect = async (state: "enable" | "disable") => {
    for (const table of ["audit_log", "shipment_events", "ledger_entries", "ledger_lines"]) {
      await owner.query(`alter table ${table} ${state} trigger ${table}_no_change`);
    }
  };
  await protect("disable");
  await owner.query(
    `truncate regions, branches, users, sessions, recovery_codes, login_throttle, audit_log,
       export_files, issued_documents, official_fees, price_lists, module_switches, work_rules, holidays,
       merchant_people, phone_codes, rate_counters, customer_privacy, assistant_months, report_sums
     restart identity cascade`,
  );
  await protect("enable");
  // الأدوار الأصلية تبقى كما في الكود، ويُحذف ما أضافته الاختبارات
  const defaults = DEFAULT_ROLES.map(({ key }) => key);
  await owner.query("delete from role_scopes where role <> all($1)", [defaults]);
  await owner.query("delete from roles where key <> all($1)", [defaults]);
  // ملف قبله نزع من دور صلاحية، ولو بقيت منزوعة لتبعت النتيجة ترتيب الملفات
  for (const { key, permissions, grants, requiresMfa } of DEFAULT_ROLES) {
    await owner.query(
      "update roles set permissions = $2, grants = $3, requires_mfa = $4 where key = $1",
      [key, permissions, grants, requiresMfa],
    );
  }

  const passwordHash = await hashPassword(PASSWORD);
  let next = 0;
  const addPerson = async (
    role: string,
    scope: Scope,
    place: { regionId?: number; branchId?: number } = {},
    extra: Partial<typeof users.$inferInsert> = {},
  ): Promise<Person> => {
    const secret = newTotpSecret();
    const phone = `0770${String(1_000_000 + next++)}`;
    const row = await db.asSystem(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          fullName: `${role} ${phone}`,
          phone,
          mustChangePassword: false,
          role,
          scope,
          mfaEnabledAt: new Date(),
          ...place,
          ...extra,
        })
        .returning();
      if (!created) throw new Error("no row");
      const totpSecret = created.mfaEnabledAt ? encryptSecret(secret, KEY) : null;
      await createSecrets(tx, { userId: created.id, passwordHash, totpSecret });
      return created;
    });
    return { id: row.id, phone, secret };
  };

  const [south, north] = await db.asSystem((tx) =>
    tx
      .insert(regions)
      .values([{ name: "الجنوب" }, { name: "الشمال" }])
      .returning(),
  );
  if (!south || !north) throw new Error("no regions");
  const [najaf, basra, mosul] = await db.asSystem((tx) =>
    tx
      .insert(branches)
      .values([
        { code: "NJF", name: "النجف", governorate: "najaf", regionId: south.id },
        { code: "BSR", name: "البصرة", governorate: "basra", regionId: south.id },
        { code: "MSL", name: "الموصل", governorate: "nineveh", regionId: north.id },
      ])
      .returning(),
  );
  if (!najaf || !basra || !mosul) throw new Error("no branches");
  await db.asSystem(async (tx) => {
    for (const { id } of [najaf, basra, mosul]) await startOwnership(tx, id);
  });

  const call = (cookie: string | null, method: string, url: string, payload?: object) =>
    app.inject({
      method: method as NonNullable<InjectOptions["method"]>,
      url,
      headers: { origin: ORIGIN },
      ...(cookie ? { cookies: { dahab_session: cookie } } : {}),
      ...(payload ? { payload } : {}),
    });

  const passwordOnly = async (phone: string, password = PASSWORD): Promise<string> => {
    const res = await call(null, "POST", "/api/auth/login", { phone, password });
    const cookie = res.cookies.find((c) => c.name === "dahab_session");
    if (!cookie) throw new Error(`login failed: ${res.body}`);
    return cookie.value;
  };
  const signIn = async (person: Person): Promise<string> => {
    const cookie = await passwordOnly(person.phone);
    // نصفّر آخر خطوة حتى يستطيع الاختبار الدخول أكثر من مرة خلال 30 ثانية
    await owner.query("update user_secrets set totp_last_step = null where user_id = $1", [
      person.id,
    ]);
    const res = await call(cookie, "POST", "/api/auth/mfa", {
      code: totpCode(person.secret, totpStep()),
    });
    if (res.statusCode !== 200) throw new Error(`mfa failed: ${res.body}`);
    return cookie;
  };

  const must = async <T>(cookie: string, method: string, url: string, body?: object) => {
    const res = await call(cookie, method, url, body);
    if (res.statusCode >= 300) throw new Error(`${method} ${url}: ${res.statusCode} ${res.body}`);
    return res.json() as T;
  };
  const scan = async (cookie: string, session: number, code: string, over: object = {}) =>
    must<ScanResult>(cookie, "POST", `/api/scan-sessions/${session}/scans`, {
      requestId: randomUUID(),
      code,
      ...over,
    });
  /** رحلة جديدة فيها شحنة واحدة، كما يحمّلها موظف المخزن */
  const loadOnTrip = async (
    cookie: string,
    number: string,
    { from, to, driver }: { from: { id: number }; to: { id: number }; driver: Person },
  ): Promise<Scan> => {
    const trip = await must<{ id: number }>(cookie, "POST", "/api/trips", {
      fromBranchId: from.id,
      toBranchId: to.id,
      driverId: driver.id,
      vehicle: null,
      expectedAt: new Date(Date.now() + 5 * 3_600_000).toISOString(),
      isRelay: false,
    });
    const session = await must<{ id: number }>(cookie, "POST", "/api/scan-sessions", {
      kind: "load",
      branchId: from.id,
      tripId: trip.id,
    });
    return (await scan(cookie, session.id, number)).scan;
  };

  /** المندوب يستلمها من تاجر لا يستعمل التطبيق */
  const pickUp = async (courier: string, number: string): Promise<void> => {
    const { merchantId, storeId } = await must<Shipment>(
      courier,
      "GET",
      `/api/shipments/${number}`,
    );
    const body = { merchantId, storeId };
    const { id } = await must<{ id: number }>(courier, "POST", "/api/handovers", body);
    await must(courier, "POST", `/api/handovers/${id}/items`, { code: number });
    await must(courier, "POST", `/api/handovers/${id}/without-app`, { receiverName: "أبو علي" });
  };
  /** راجع وصل مخزن فرعه، ويستلمه تاجره هناك */
  const returnToMerchant = async (
    cookie: string,
    number: string,
    branch: { id: number },
  ): Promise<void> => {
    const { merchantId } = await must<Shipment>(cookie, "GET", `/api/shipments/${number}`);
    const session = await must<{ id: number }>(cookie, "POST", "/api/scan-sessions", {
      ...{ kind: "to_merchant", branchId: branch.id, merchantId },
    });
    const { scan: result } = await scan(cookie, session.id, number);
    if (!result.ok) throw new Error(`return of ${number}: ${result.reason}`);
    const end = { reportMissing: false, note: null };
    await must(cookie, "POST", `/api/scan-sessions/${session.id}/close`, end);
    const open = await must<HandoverList>(
      cookie,
      "GET",
      `/api/handovers?kind=return&merchantId=${merchantId}&branchId=${branch.id}`,
    );
    for (const { id } of open.items) {
      await must(cookie, "POST", `/api/handovers/${id}/without-app`, { receiverName: "أبو علي" });
    }
  };

  return {
    config,
    must,
    scan,
    loadOnTrip,
    pickUp,
    returnToMerchant,
    app,
    filesDir,
    db,
    owner,
    call,
    signIn,
    passwordOnly,
    addPerson,
    south,
    north,
    najaf,
    basra,
    mosul,
    close: async () => {
      await app.close();
      await db.close();
      await owner.end();
    },
  };
}
export type World = Awaited<ReturnType<typeof createWorld>>;
