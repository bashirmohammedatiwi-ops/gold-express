/** من يطرق الأبواب: من ليس المكان مكانه، وصاحبه، ومن كان فيه ثم توقف، وموظف من كل دور */
import { onlyReads, type Permission } from "@dahab/shared";
import { sha256 } from "../src/lib/crypto.ts";
import { owner } from "./company.ts";
import {
  carrierUser,
  hire,
  key,
  member,
  memberOf,
  newPhone,
  one,
  staff,
  staying,
  type Visitor,
} from "./logins.ts";
import type { Operation } from "./paths.ts";

/** فرع بلا أي عمل. كل ما يراه من فيه تسرب من غيره */
export const emptyBranch = await one(
  `insert into branches (code, name, governorate, region_id)
   select 'EMP', 'فرع الفحص', 'maysan', region_id from branches limit 1 returning id`,
);
await owner.query(
  `insert into branch_ownerships (branch_id, party_id) select $1, id from parties where kind = 'company'`,
  [emptyBranch],
);
/** إقليم بلا أي فرع */
const emptyRegion = await one("insert into regions (name) values ('إقليم الفحص') returning id");
/** له كل ما يُمنح في فرع أو إقليم، فلا يمنعه إلا نطاقه. إدارة النظام لا تُمنح من الشاشات */
await owner.query(
  `insert into roles (key, label, hint, permissions, grants, requires_mfa)
     select 'sweep_all', 'كل شيء في فرعه', '', array(select distinct unnest(permissions) from roles except select 'system.manage'),
       '{}', false;
   insert into roles (key, label, hint, permissions, grants, requires_mfa)
     values ('sweep_none', 'لا شيء', '', '{}', '{}', false);
   insert into role_scopes (role, scope) values ('sweep_all', 'branch'), ('sweep_all', 'region'), ('sweep_none', 'branch')`,
);

/** تاجر جديد بلا أي عمل */
export const emptyMerchant = await one(
  `insert into merchants (name, phone, branch_id) values ('تاجر الفحص', $1, $2) returning id`,
  [newPhone(), emptyBranch],
);
/** ما في المكان الفارغ لمن يعمل فيه: يُرسل مكان كل رقم لا نفحصه، فيصل الطلب إلى الذي نفحصه */
export const own: Record<string, string> = {
  branches: emptyBranch,
  merchants: emptyMerchant,
  stores: await one(
    "insert into stores (merchant_id, branch_id, name) values ($1, $2, 'متجر الفحص') returning id",
    [emptyMerchant, emptyBranch],
  ),
  couriers: await hire("courier", "branch", emptyBranch),
  users: await hire("operations", "branch", emptyBranch),
  stations: await one(
    "insert into stations (branch_id, name, kind) values ($1, 'محطة الفحص', 'pickup_point') returning id",
    [emptyBranch],
  ),
};

const ALL_POWERS = "{fee.read,amount.approve,claims.open,exports.download,money.use,team.manage}";

/** شركة توصيل لم نسلّمها شيئاً، ومن يعمل من بوابته وعنده شحنات */
const emptyCarrier = await one(
  `insert into merchants (name, phone, branch_id) values ('توصيل الفحص', $1, $2) returning id`,
  [newPhone(), emptyBranch],
);
await owner.query(
  `insert into carriers (merchant_id, link, started_at, created_by)
     select $1, 'portal', now(), created_by from carriers limit 1`,
  [emptyCarrier],
);
export const busiestCarrier = await one(
  `select p.carrier_id as id from carrier_parcels p join carriers c on c.merchant_id = p.carrier_id
   where c.link = 'portal' group by p.carrier_id order by count(*) desc limit 1`,
);

/** أكثرهم شحنات، وله كل ما في تطبيق التاجر */
export const busiest = await one(
  `select merchant_id as id from shipments group by merchant_id order by count(*) desc limit 1`,
);
/** الشريك: من بوابته يرى تجاره وحدهم. ومنصة أخرى كان عندها تاجر منهم ثم انتهى ربطه */
export const partner = await one(
  "select merchant_id as id from partners order by merchant_id limit 1",
);
export const partnersShop = await one(
  `select merchant_id as id from partner_links where partner_id = $1 and status = 'active'
   order by id limit 1`,
  [partner],
);
const otherPartner = await one(
  `insert into merchants (name, phone, branch_id) values ('منصة الفحص', $1, $2) returning id`,
  [newPhone(), emptyBranch],
);
await owner.query(
  `insert into partners (merchant_id, pays, requests_per_minute, created_by)
     select $1, pays, requests_per_minute, created_by from partners limit 1`,
  [otherPartner],
);
await owner.query(
  `insert into partner_links (partner_id, merchant_id, reference, name, status, key_id, decided_at)
     select $1, merchant_id, reference, name, 'ended', null, now()
     from partner_links where merchant_id = $2 limit 1`,
  [otherPartner, partnersShop],
);
await owner.query(
  `insert into partner_links (partner_id, merchant_id, reference, name, status, key_id, decided_at)
     values ($1, $2, 'sweep', 'متجر انتهى ربطه', 'ended', null, now())`,
  [otherPartner, busiest],
);

/** تغطية بكل الصلاحيات. days: كم يوماً مضى على آخر أيامها، وسالبة إذا بقي لها */
const cover = (userId: string, branchId: string, days: number, endedAt: string | null = null) =>
  one(
    `insert into branch_covers (user_id, role, branch_id, starts_on, ends_on, reason, given_by,
       given_by_name, ended_at, ended_by_name, end_reason)
     select $1, 'sweep_all', $2, current_date - 30, current_date - $3::int, 'الفحص', id, 'الفحص',
       $4::timestamptz, case when $4::text is not null then 'الفحص' end,
       case when $4::text is not null then 'الفحص' end
     from users where role = 'hq_admin' limit 1 returning id`,
    [userId, branchId, days, endedAt],
  );

type Doors = Record<Operation["door"], Visitor>;
export const stranger: Visitor = { name: "بلا دخول" };
/** دخل ولا يملك شيئاً */
export const powerless: Doors = {
  staff: await staff("موظف بلا صلاحية", await hire("sweep_none", "branch", emptyBranch)),
  merchant: await member("موظف تاجر بلا صلاحية", await memberOf("accountant", "{}", emptyMerchant)),
  carrier: await carrierUser("موظف شركة بلا إدارة", "worker", emptyCarrier),
  key: await key("مفتاح بلا صلاحية", "accountant", "{}", emptyMerchant),
  partner: await member("موظف شريك بلا صلاحية", await memberOf("accountant", "{}", otherPartner)),
};
export const busyBranch = await one("select branch_id as id from merchants where id = $1", [
  busiest,
]);
/** يملك كل شيء، في مكان فارغ */
export const outsider: Doors = {
  staff: await staff("مدير فرع آخر", await hire("sweep_all", "branch", emptyBranch)),
  merchant: await member("صاحب حساب آخر", await memberOf("owner", ALL_POWERS, emptyMerchant)),
  carrier: await carrierUser("مدير شركة أخرى", "manager", emptyCarrier),
  key: await key("مفتاح تاجر آخر", "store_manager", ALL_POWERS, emptyMerchant),
  partner: await member("شريك آخر", await memberOf("owner", ALL_POWERS, otherPartner)),
};
const coveringElsewhere = await hire("sweep_all", "branch", busyBranch);
/** كل من ليس المكان مكانه. من يغطي فرعاً آخر الآن لا يرى فرعه هو حتى يرجع إليه */
export const outsidersAt: Record<Operation["door"], Visitor[]> = {
  merchant: [outsider.merchant],
  carrier: [outsider.carrier],
  key: [
    outsider.key,
    {
      ...(await key("مفتاح شريك انتهى ربطه", "store_manager", ALL_POWERS, otherPartner)),
      actsFor: busiest,
    },
  ],
  partner: [outsider.partner],
  staff: [
    outsider.staff,
    await staff("مدير إقليم آخر", await hire("sweep_all", "region", null, emptyRegion)),
    await staff(
      "من فرعه هنا ويغطي غيره",
      coveringElsewhere,
      await cover(coveringElsewhere, emptyBranch, -30),
    ),
  ],
};
const ownerOf = (merchantId: string) =>
  one("select id from merchant_members where merchant_id = $1 and job = 'owner'", [merchantId]);
const [boss, seller, agent] = [
  await one("select id from users where role = 'hq_admin' limit 1"),
  await ownerOf(busiest),
  await ownerOf(partner),
];
/** صاحب المكان نفسه، به نتأكد أن ما نطلبه موجود */
export const insider: Doors = {
  staff: await staying(() => staff("الإدارة العامة", boss)),
  merchant: await staying(() => member("صاحب الحساب", seller)),
  carrier: await staying(() => carrierUser("مدير الشركة", "manager", busiestCarrier)),
  key: await staying(() => key("مفتاح التاجر نفسه", "store_manager", ALL_POWERS, busiest)),
  partner: await staying(() => member("الشريك", agent)),
};

const courier = await one(
  "select courier_id as id from courier_manifests order by id desc limit 1",
);
/** ما لا تفتحه الإدارة العامة يفتحه مدير الفرع نفسه، أو مندوبه من تطبيقه */
export const insidersAt: Record<Operation["door"], Visitor[]> = {
  merchant: [insider.merchant],
  partner: [insider.partner],
  carrier: [insider.carrier],
  key: [insider.key],
  staff: [
    insider.staff,
    await staff("مدير الفرع نفسه", await hire("sweep_all", "branch", busyBranch)),
    await staff("المندوب نفسه", courier),
  ],
};

/** كان المكان مكانه ثم توقف. جلسته ما زالت في متصفحه، ولا تفتح شيئاً */
async function gone(): Promise<Record<Operation["door"], Visitor[]>> {
  const stop = async (visitor: Visitor, sql: string, ...values: unknown[]) => {
    await owner.query(sql, values);
    return visitor;
  };
  const here = () => hire("sweep_all", "branch", busyBranch);
  const [stopped, moved, left, late] = [await here(), await here(), await here(), await here()];
  const closed = await one(
    `insert into branches (code, name, governorate, region_id, is_active)
     select 'CLS', 'فرع مغلق', 'maysan', region_id, false from branches limit 1 returning id`,
  );
  const home = () => hire("sweep_none", "branch", emptyBranch);
  const [covered, returned] = [await home(), await home()];
  const sessionOf = "update sessions set %s where user_id = $1";
  const seller = await memberOf("store_manager", ALL_POWERS, busiest);
  const agent = await memberOf("store_manager", ALL_POWERS, partner);
  const worker = await carrierUser("موظف شركة أُوقف", "manager", busiestCarrier);
  const stopMember =
    "update merchant_members set stopped_at = now(), stop_reason = 'support' where id = $1";
  const usedKey = await key("مفتاح أُوقف", "store_manager", ALL_POWERS, busiest);
  return {
    staff: [
      await stop(
        await staff("موظف أُوقف", stopped),
        "update users set is_active = false where id = $1",
        stopped,
      ),
      await stop(
        await staff("موظف أُغلق فرعه", moved),
        "update users set branch_id = $2 where id = $1",
        ...[moved, closed],
      ),
      await stop(
        await staff("موظف خرج من جهازه", left),
        sessionOf.replace("%s", "revoked_at = now()"),
        left,
      ),
      await stop(
        await staff("موظف انتهت جلسته", late),
        sessionOf.replace("%s", "expires_at = now() - interval '1 second'"),
        late,
      ),
      await staff("موظف مر آخر يوم لتغطيته", covered, await cover(covered, busyBranch, 1)),
      await staff(
        "موظف أُنهيت تغطيته",
        returned,
        await cover(returned, busyBranch, -30, new Date().toISOString()),
      ),
    ],
    merchant: [await stop(await member("موظف تاجر أُوقف", seller), stopMember, seller)],
    partner: [await stop(await member("موظف شريك أُوقف", agent), stopMember, agent)],
    carrier: [
      await stop(
        worker,
        "update carrier_users set stopped_at = now() where id = (select user_id from carrier_sessions where token_hash = $1)",
        sha256(worker.cookies?.dahab_carrier ?? ""),
      ),
    ],
    key: [
      await stop(
        usedKey,
        `update merchant_members set stopped_at = now(), stop_reason = 'support'
         where id = (select member_id from merchant_keys where key_hash = $1)`,
        sha256(usedKey.key ?? ""),
      ),
    ],
  };
}
export const goneAt = await gone();

/** موظف في كل دور ومكان، حيث يعمل أكثر التجار شحنات */
export async function crew(): Promise<Visitor[]> {
  const { rows } = await owner.query<{
    role: string;
    label: string;
    scope: string;
    permissions: Permission[];
  }>(
    `select r.key as role, r.label, s.scope, r.permissions || r.grants as permissions from roles r join role_scopes s on s.role = r.key
     where r.key not like 'sweep%' order by r.key, s.scope`,
  );
  const branchId = await one("select branch_id as id from merchants where id = $1", [busiest]);
  const regionId = await one("select region_id as id from branches where id = $1", [branchId]);
  const all: Visitor[] = [];
  for (const { role, label, scope, permissions } of rows) {
    const inBranch = scope === "branch" ? branchId : null;
    const id = await hire(role, scope, inBranch, scope === "region" ? regionId : null);
    const worker = await staying(() => staff(label, id));
    all.push(Object.assign(worker, { onlyReads: onlyReads({ permissions }) }));
  }
  return all;
}
