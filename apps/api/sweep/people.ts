/** من يطرق الأبواب. الجلسات تُكتب في القاعدة مباشرة، فلا يقف حد الدخول في الطريق */
import { newToken, sha256 } from "../src/lib/crypto.ts";
import { newSecret } from "../src/modules/merchant-keys/key-auth.ts";
import { app, MERCHANT_ORIGIN, owner, STAFF_ORIGIN } from "./company.ts";
import type { Operation } from "./paths.ts";

/** ما يحمله الطلب ليدخل */
export interface Visitor {
  name: string;
  cookies?: Record<string, string>;
  key?: string;
}

const one = async (sql: string, values: unknown[] = []): Promise<string> => {
  const { rows } = await owner.query<{ id: string }>(sql, values);
  if (!rows[0]) throw new Error(`nobody: ${sql}`);
  return rows[0].id;
};

async function staff(name: string, userId: string): Promise<Visitor> {
  const token = newToken();
  await owner.query(
    `update users set must_change_password = false, mfa_enabled_at = coalesce(mfa_enabled_at, now())
     where id = $1`,
    [userId],
  );
  await owner.query(
    `insert into sessions (user_id, token_hash, mfa_passed_at, expires_at)
     values ($1, $2, now(), now() + interval '1 day')`,
    [userId, sha256(token)],
  );
  return { name, cookies: { dahab_session: token } };
}

let phones = 0;
const newPhone = () => `0789${String(1_000_000 + phones++)}`;

async function hire(
  role: string,
  scope: string,
  branchId: string | null,
  regionId: string | null = null,
): Promise<string> {
  return one(
    `insert into users (full_name, phone, role, scope, branch_id, region_id, must_change_password, mfa_enabled_at)
     values ('زائر الفحص', $1, $2, $3, $4, $5, false, now()) returning id`,
    [newPhone(), role, scope, branchId, regionId],
  );
}

/** فرع بلا أي عمل. كل ما يراه من فيه تسرب من غيره */
export const emptyBranch = await one(
  `insert into branches (code, name, governorate, region_id)
   select 'EMP', 'فرع الفحص', 'maysan', region_id from branches limit 1 returning id`,
);
/** له كل ما يُمنح في فرع، فلا يمنعه إلا نطاقه */
await owner.query(
  `insert into roles (key, label, hint, permissions, grants, requires_mfa, is_staff)
     select 'sweep_all', 'كل شيء في فرعه', '', array(select distinct unnest(permissions) from roles),
       '{}', false, true;
   insert into roles (key, label, hint, permissions, grants, requires_mfa, is_staff)
     values ('sweep_none', 'لا شيء', '', '{}', '{}', false, true);
   insert into role_scopes (role, scope) values ('sweep_all', 'branch'), ('sweep_none', 'branch')`,
);

async function member(name: string, memberId: string): Promise<Visitor> {
  const token = newToken();
  const personId = await one(
    `insert into merchant_people (phone, password_hash) select phone, 'x' from merchant_members where id = $1
     on conflict (phone) do update set phone = excluded.phone returning id`,
    [memberId],
  );
  await owner.query(
    "update merchant_members set person_id = $1, joined_at = now() where id = $2 and person_id is null",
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

/** تاجر جديد بلا أي عمل */
export const emptyMerchant = await one(
  `insert into merchants (name, phone, branch_id) values ('تاجر الفحص', $1, $2) returning id`,
  [newPhone(), emptyBranch],
);
const memberOf = (job: string, powers: string, merchantId = emptyMerchant) =>
  one(
    `insert into merchant_members (merchant_id, full_name, phone, job, powers, all_stores,
       discount_per_shipment, discount_per_day)
     values ($1, 'زائر الفحص', $2, $3, $4, true, 0, 0) returning id`,
    [merchantId, newPhone(), job, powers],
  );
async function key(
  name: string,
  job: string,
  powers: string,
  merchantId = emptyMerchant,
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

const ALL_POWERS = "{fee.read,amount.approve,claims.open,exports.download,money.use,team.manage}";
/** أكثرهم شحنات، وله كل ما في تطبيق التاجر */
export const busiest = await one(
  `select merchant_id as id from shipments group by merchant_id order by count(*) desc limit 1`,
);

type Doors = Record<Operation["door"], Visitor>;
export const stranger: Visitor = { name: "بلا دخول" };
/** دخل ولا يملك شيئاً */
export const powerless: Doors = {
  staff: await staff("موظف بلا صلاحية", await hire("sweep_none", "branch", emptyBranch)),
  merchant: await member("موظف تاجر بلا صلاحية", await memberOf("accountant", "{}")),
  key: await key("مفتاح بلا صلاحية", "accountant", "{}"),
};
/** يملك كل شيء، في مكان فارغ */
export const outsider: Doors = {
  staff: await staff("مدير فرع آخر", await hire("sweep_all", "branch", emptyBranch)),
  merchant: await member("صاحب حساب آخر", await memberOf("owner", ALL_POWERS)),
  key: await key("مفتاح تاجر آخر", "store_manager", ALL_POWERS),
};
/** صاحب المكان نفسه، به نتأكد أن ما نطلبه موجود */
export const insider: Doors = {
  staff: await staff(
    "الإدارة العامة",
    await one("select id from users where role = 'hq_admin' limit 1"),
  ),
  merchant: await member(
    "صاحب الحساب",
    await one("select id from merchant_members where merchant_id = $1 and job = 'owner'", [
      busiest,
    ]),
  ),
  key: await key("مفتاح التاجر نفسه", "store_manager", ALL_POWERS, busiest),
};

/** موظف في كل دور ومكان، حيث يعمل أكثر التجار شحنات */
export async function crew(): Promise<Visitor[]> {
  const { rows } = await owner.query<{ role: string; label: string; scope: string }>(
    `select r.key as role, r.label, s.scope from roles r join role_scopes s on s.role = r.key
     where r.is_staff and r.key not like 'sweep%' order by r.key, s.scope`,
  );
  const branchId = await one("select branch_id as id from merchants where id = $1", [busiest]);
  const regionId = await one("select region_id as id from branches where id = $1", [branchId]);
  const all: Visitor[] = [];
  for (const { role, label, scope } of rows) {
    const inBranch = scope === "branch" ? branchId : null;
    const id = await hire(role, scope, inBranch, scope === "region" ? regionId : null);
    all.push(await staff(label, id));
  }
  return all;
}

export interface Asked {
  method: Operation["method"];
  url: string;
  payload?: unknown;
}
export async function ask(visitor: Visitor, { method, url, payload }: Asked) {
  await owner.query("delete from rate_counters");
  return app.inject({
    ...{ method, url },
    headers: {
      origin: url.startsWith("/api/merchant-app/") ? MERCHANT_ORIGIN : STAFF_ORIGIN,
      ...(visitor.key && { authorization: `Bearer ${visitor.key}` }),
      ...(payload !== undefined && { "content-type": "application/json" }),
    },
    ...(visitor.cookies && { cookies: visitor.cookies }),
    ...(payload !== undefined && { payload: JSON.stringify(payload) }),
  });
}
