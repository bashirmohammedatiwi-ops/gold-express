/** كيف يدخل من يطرق الأبواب. الجلسات تُكتب في القاعدة مباشرة، فلا يقف حد الدخول في الطريق */
import { MERCHANT_HEADER } from "@dahab/shared";
import type { InjectOptions, LightMyRequestResponse } from "fastify";
import {
  encryptSecret,
  hashPassword,
  newToken,
  newTotpSecret,
  sha256,
  totpCode,
  totpStep,
} from "../src/lib/crypto.ts";
import { newSecret } from "../src/modules/merchant-keys/key-auth.ts";
import {
  app,
  CARRIERS_ORIGIN,
  KEY,
  MERCHANT_ORIGIN,
  messaging,
  owner,
  STAFF_ORIGIN,
} from "./company.ts";
import type { Operation } from "./paths.ts";

/** ما يحمله الطلب ليدخل */
export interface Visitor {
  name: string;
  cookies?: Record<string, string>;
  key?: string;
  /** شريك يقول إنه يعمل باسم هذا التاجر */
  actsFor?: string;
  /** دوره اطلاع فقط */
  onlyReads?: boolean;
  /** يدخل من جديد. لمن بقاؤه داخلاً شرط الفحص */
  again?: () => Promise<void>;
}

/**
 * من يعمل ما يعمله صاحب الحساب قد يخرج منه: غيّر كلمة مروره، أو أوقف نفسه. فيُعاد دخوله، وإلا صار كل
 * ما بعده «انتهت الجلسة» وبدا سليماً
 */
export async function staying(enter: () => Promise<Visitor>): Promise<Visitor> {
  const visitor = await enter();
  return Object.assign(visitor, {
    again: async () => void Object.assign(visitor, await enter()),
  });
}

export const one = async (sql: string, values: unknown[] = []): Promise<string> => {
  const { rows } = await owner.query<{ id: string }>(sql, values);
  if (!rows[0]) throw new Error(`nobody: ${sql}`);
  return rows[0].id;
};

export async function staff(
  name: string,
  userId: string,
  coverId: string | null = null,
): Promise<Visitor> {
  const token = newToken();
  await owner.query(
    `update users set must_change_password = false, is_active = true,
       mfa_enabled_at = coalesce(mfa_enabled_at, now()) where id = $1`,
    [userId],
  );
  await owner.query(
    `insert into sessions (user_id, token_hash, mfa_passed_at, expires_at, cover_id)
     values ($1, $2, now(), now() + interval '1 day', $3)`,
    [userId, sha256(token), coverId],
  );
  return { name, cookies: { dahab_session: token } };
}

const VISITOR = "زائر الفحص";
let phones = 0;
export const newPhone = () => `0789${String(1_000_000 + phones++)}`;

export async function hire(
  role: string,
  scope: string,
  branchId: string | null,
  regionId: string | null = null,
): Promise<string> {
  return one(
    `insert into users (full_name, phone, role, scope, branch_id, region_id, must_change_password, mfa_enabled_at)
     values ($6, $1, $2, $3, $4, $5, false, now()) returning id`,
    [newPhone(), role, scope, branchId, regionId, VISITOR],
  );
}

const totpSecret = newTotpSecret();
/** كلمة سر لا يكتبها أحد هنا. حقيقية الشكل، فمسار يقارنها يرفضها ولا ينكسر */
const passwordHash = await hashPassword(newToken());
/** رمز الخطوة الثانية الآن. مفتاح واحد لكل أصحاب الحسابات هنا */
export const codeNow = (): string => totpCode(totpSecret, totpStep());

export async function member(name: string, memberId: string): Promise<Visitor> {
  const token = newToken();
  const personId = await one(
    `insert into merchant_people (phone, password_hash, totp_secret, totp_confirmed_at)
     select phone, $3, $2, now() from merchant_members where id = $1
     on conflict (phone) do update set totp_secret = $2, totp_confirmed_at = now() returning id`,
    [memberId, encryptSecret(totpSecret, KEY), passwordHash],
  );
  await owner.query(
    `update merchant_members set person_id = $1, joined_at = coalesce(joined_at, now()),
       stopped_at = null, stop_reason = null where id = $2`,
    [personId, memberId],
  );
  const deviceId = await one(
    `insert into merchant_devices (person_id, token_hash) values ($1, $2) returning id`,
    [personId, sha256(newToken())],
  );
  await owner.query(
    `insert into merchant_sessions (person_id, device_id, member_id, token_hash, expires_at)
     values ($1, $2, $3, $4, now() + interval '1 day')`,
    [personId, deviceId, memberId, sha256(token)],
  );
  return { name, cookies: { dahab_merchant: token } };
}

export const memberOf = (job: string, powers: string, merchantId: string) =>
  one(
    `insert into merchant_members (merchant_id, full_name, phone, job, powers, all_stores,
       discount_per_shipment, discount_per_day)
     values ($1, 'زائر الفحص', $2, $3, $4, true, 0, 0) returning id`,
    [merchantId, newPhone(), job, powers],
  );
export async function key(
  name: string,
  job: string,
  powers: string,
  merchantId: string,
): Promise<Visitor> {
  const memberId = await memberOf(job, powers, merchantId);
  const secret = newSecret("live");
  await owner.query(
    `insert into merchant_keys (member_id, merchant_id, name, mode, work, key_hash, tail, addresses)
     values ($1, $2, 'مفتاح الفحص', 'live', 'store', $3, '', '{}')`,
    [memberId, merchantId, sha256(secret)],
  );
  return { name, key: secret };
}

export async function carrierUser(name: string, job: string, carrierId: string): Promise<Visitor> {
  const token = newToken();
  const userId = await one(
    `insert into carrier_users (carrier_id, full_name, phone, job, password_hash, added_by_name, joined_at)
     values ($1, 'زائر الفحص', $2, $3, 'x', 'الفحص', now()) returning id`,
    [carrierId, newPhone(), job],
  );
  const deviceId = await one(
    "insert into carrier_devices (user_id, token_hash) values ($1, $2) returning id",
    [userId, sha256(newToken())],
  );
  await owner.query(
    `insert into carrier_sessions (user_id, device_id, token_hash, expires_at)
     values ($1, $2, $3, now() + interval '1 day')`,
    [userId, deviceId, sha256(token)],
  );
  return { name, cookies: { dahab_carrier: token } };
}

/** صورة أو جدول يُرفع بدل جسم مكتوب */
export interface Sent {
  type: string;
  bytes: Buffer;
}
export interface Asked {
  method: Operation["method"];
  url: string;
  payload?: unknown;
  file?: Sent | undefined;
}
const originOf = (url: string): string => {
  if (url.startsWith("/api/merchant-app/")) return MERCHANT_ORIGIN;
  return url.startsWith("/api/carrier-app/") ? CARRIERS_ORIGIN : STAFF_ORIGIN;
};
const CLEARED = [
  "delete from rate_counters",
  "update merchant_people set totp_last_step = null where totp_last_step is not null",
  `update export_files set created_at = created_at - interval '2 days'
   where user_name = '${VISITOR}' and created_at > now() - interval '1 day'`,
];
let clearing: Promise<unknown> = Promise.resolve();
/** واحداً بعد واحد: لو مسح اثنان معاً لانتظر كل منهما سطراً عند الآخر */
const clear = () => {
  clearing = clearing.then(async () => {
    for (const sql of CLEARED) await owner.query(sql);
  });
  return clearing;
};
/** حد المحاولات وحد ملفات اليوم يعيدان الرفض بدل ما وراء الباب. والرمز لا يُقبل مرتين */
const hasLimit = ({ statusCode, body }: LightMyRequestResponse): boolean =>
  statusCode === 429 || (statusCode === 202 && body.includes('"over_limit"'));
const hasCode = (payload: unknown): boolean =>
  payload !== null && typeof payload === "object" && "code" in payload;

let asks = 0;
/** لكل طلب عنوان جهاز آخر: حد الطلبات من العنوان الواحد في الدقيقة أقل مما نرسله هنا */
const newAddress = (): string => {
  asks += 1;
  return `10.${(asks >> 16) & 255}.${(asks >> 8) & 255}.${asks & 255}`;
};

function requestOf(visitor: Visitor, { method, url, payload, file }: Asked): InjectOptions {
  const type = file?.type ?? (payload === undefined ? undefined : "application/json");
  return {
    ...{ method, url, remoteAddress: newAddress() },
    headers: {
      origin: originOf(url),
      ...(visitor.key && { authorization: `Bearer ${visitor.key}` }),
      ...(visitor.actsFor && { [MERCHANT_HEADER]: visitor.actsFor }),
      ...(type && { "content-type": type }),
    },
    ...(visitor.cookies && { cookies: visitor.cookies }),
    ...(payload !== undefined && { payload: JSON.stringify(payload) }),
    ...(file && { payload: file.bytes }),
  };
}

export async function ask(visitor: Visitor, asked: Asked): Promise<LightMyRequestResponse> {
  if (hasCode(asked.payload)) await clear();
  const knock = () => app.inject(requestOf(visitor, asked));
  let response = await knock();
  if (hasLimit(response)) {
    await clear();
    response = await knock();
  }
  if (response.statusCode === 401 && visitor.again) {
    await visitor.again();
    response = await knock();
  }
  // طلب لم يصل إلى ما نفحصه يبدو سليماً. هكذا بقي نصف الطلبات المؤذية بلا فحص حتى عددناها
  if (response.body.includes('"rate_limited"')) throw new Error(`${asked.url}: asked too often`);
  const isOff = response.body.includes('"messages_off"');
  return isOff ? messaging.inject(requestOf(visitor, asked)) : response;
}
