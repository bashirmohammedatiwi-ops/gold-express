/**
 * ما لا يوجد في الشركة التجريبية: نقل فرع، وتغطية، وتفعيل، وملف مرفوع. يُكتب في القاعدة مباشرة في
 * فرع أكثر التجار شحنات، ليكون لكل مسار ما يُفتح. لا نحتاج قيده ولا سجله، فهو باب يُطرق فقط.
 */
import { FolderStore } from "../src/lib/file-store.ts";
import { FILES, owner } from "./company.ts";
import { busiest, busyBranch, partner, partnersShop } from "./people.ts";

const [people] = (
  await owner.query<{ boss: string; courier: string; clerk: string; owner: string; photo: string }>(
    `select (select id from users where role = 'hq_admin' and is_active limit 1) as boss,
       (select id from users where role = 'courier' and branch_id = $1 limit 1) as courier,
       (select id from users where role = 'accountant' and branch_id = $1 limit 1) as clerk,
       (select id from merchant_members where merchant_id = $2 and job = 'owner') as owner,
       (select id from photos where removed_at is null limit 1) as photo`,
    [busyBranch, busiest],
  )
).rows;
if (!people?.clerk || !people.courier || !people.photo) throw new Error("demo data is incomplete");

const { boss, courier, clerk, owner: seller, photo } = people;
const otherBranch = `(select id from branches where id <> ${busyBranch} and is_active order by id limit 1)`;
const shipment = `(select id from shipments where merchant_id = ${busiest} order by id desc limit 1)`;
const list = "(select id from price_lists order by id limit 1)";
/** فرع اكتمل نقله، وفرع ما زالت ملفاته تُجهّز */
const moved = `(select id from openings where branch_id = ${busyBranch})`;
const moving = `(select id from openings where branch_id <> ${busyBranch})`;
const hisKey = `(select member_id from merchant_keys where merchant_id = ${busiest} and mode = 'live'
  order by member_id desc limit 1)`;
const image = (copy: string) =>
  `with kept as (insert into photos (merchant_id, user_id, stored_as, small_as, hash, bytes, width, height)
     select ${busiest}, '${clerk}', stored_as, small_as, '${copy}', bytes, width, height
     from photos where id = ${photo} returning id)`;

const ready = await new FolderStore(FILES).save(Buffer.from("ملف"));
const ROWS = [
  `insert into branch_covers (user_id, role, branch_id, starts_on, ends_on, reason, given_by, given_by_name)
   values ('${clerk}', 'accountant', ${otherBranch}, current_date, current_date + 9, 'إجازة', '${boss}', 'مدير')`,
  `insert into price_requests (price_list_id, governorate, is_center, fee, effective_from, prepared_by, prepared_by_name)
   values (${list}, 'basra', true, 7000, now() + interval '9 days', '${boss}', 'مدير')`,
  `insert into floor_requests (kind, governorate, is_center, min_fee, prepared_by, prepared_by_name)
   values ('delivery', 'basra', true, 2500, '${boss}', 'مدير')`,
  `insert into saved_searches (user_id, name, filters) values ('${boss}', 'بحثي', '{}')`,
  `insert into late_shipments (request_id, merchant_id, member_id, fields, written_at)
   values (gen_random_uuid(), ${busiest}, ${seller}, '{}', now())`,
  `insert into merchant_goods (merchant_id, name, price) values (${busiest}, 'عطر', 9000)`,
  `insert into holidays (day, name) values (current_date + 40, 'عيد')`,
  `insert into reasons (kind, label, is_built_in) values ('postpone', 'سبب أضافته الإدارة', false)`,
  `insert into bags (code, from_branch_id, to_branch_id, status, opened_by)
   values ('BAG-SWEEP', ${busyBranch}, ${otherBranch}, 'sealed', '${clerk}')`,
  `insert into courier_leaves (courier_id, from_day, to_day) values ('${courier}', current_date + 3, current_date + 4)`,
  `insert into device_requests (user_id, token_hash) values ('${courier}', 'sweep')`,
  `insert into scan_sessions (kind, branch_id, opened_by, opened_by_name) values ('receive', ${busyBranch}, '${clerk}', 'أمين')`,
  `insert into unplaced_results (request_id, courier_id, branch_id, shipment_id, result, happened_at, message)
   values (gen_random_uuid(), '${courier}', ${busyBranch}, ${shipment}, 'deliver', now(), 'سُجلت لغيره')`,
  `insert into customer_lookups (actor_id, merchant_id, masked_phone, phone_fingerprint, source, shipment_id)
   values ('${boss}', ${busiest}, '0770****000', 'sweep', 'own', null)`,
  `insert into customer_lookups (member_id, merchant_id, masked_phone, phone_fingerprint, source, shipment_id)
   values (${seller}, ${busiest}, '0770****000', 'sweep', 'own', null)`,
  `insert into announcements (title, text, branch_id, audience, by_phone, prepared_by, prepared_by_name)
   values ('إعلان', 'نص الإعلان', ${busyBranch}, 'all', false, '${clerk}', 'مدير')`,
  `insert into partner_commissions (partner_id, way, value, status, reason, prepared_by, prepared_by_name)
   values (${partner}, 'percent', 12, 'waiting', 'اتفاق جديد', '${boss}', 'مدير')`,
  `insert into payee_requests (merchant_id, method, receivers, asked_by_name) values (${busiest}, 'at_branch', '{علي}', 'صاحبه')`,
  `${image("sweep-activation")} insert into merchant_activations
     (merchant_id, phone, contract_phone, started_by, started_by_name, set_up_at, photo_id, photo_hash, sent_by, sent_at)
   select ${busiest}, '07701112233', '07701112233', '${clerk}', 'موظف', now(), id, 'sweep', '${clerk}', now() from kept`,
  // ملف رفعه التاجر، وملف رفعه موظفنا له
  `insert into shipment_uploads (merchant_id, member_id, name, headers, columns, branch_id)
   values (${busiest}, ${seller}, 'طلبات.xlsx', '["الاسم"]', '{}', ${busyBranch})`,
  `insert into shipment_uploads (merchant_id, user_id, user_name, name, headers, columns, branch_id)
   values (${busiest}, '${boss}', 'مدير', 'طلبات.xlsx', '["الاسم"]', '{}', ${busyBranch})`,
  `insert into shipment_upload_rows (upload_id, line, cells, problem)
   select id, 2, '["علي"]', 'بلا هاتف' from shipment_uploads`,
  `insert into assistant_changes (id, merchant_id, shipment_id, kind, way, ticket_id)
   select gen_random_uuid(), ${busiest}, ${shipment}, 'phone', 'now', max(id) from tickets`,
  // طلب في طردين، وصورة تسليمه
  `update shipments set order_number = number, parcel_no = 1, parcel_count = 2 where id = ${shipment}`,
  `${image("sweep-door")} insert into shipment_photos (id, shipment_id, courier_id, photo_id)
   select gen_random_uuid(), s.id, s.courier_id, kept.id from shipments s, kept
   where s.merchant_id = ${busiest} and s.status = 'delivered' and s.courier_id is not null
   order by s.id desc limit 1`,
  // صورة ينتظر السيرفر ملفها من هاتف المندوب
  `insert into shipment_photos (id, shipment_id, courier_id)
   select gen_random_uuid(), id, courier_id from shipments
   where merchant_id = ${busiest} and courier_id is not null order by id desc limit 1`,
  `insert into branch_routes (from_branch_id, to_branch_id, carried_by, driver_id, cost_center, cost_outskirts)
   values (${busyBranch}, ${otherBranch}, 'courier', '${courier}', 1000, 2000) on conflict do nothing`,
  // نقل الفرع من النظام القديم وما بعده
  `insert into openings (branch_id, started_by, status, approved_by, approved_by_name, approved_at,
     balance, stage_before)
   values (${busyBranch}, '${boss}', 'approved', '${boss}', 'مدير', now(), 0, 'not_started')`,
  `insert into openings (branch_id, started_by) values (${otherBranch}, '${boss}')`,
  `insert into opening_files (opening_id, kind, name, uploaded_by, uploaded_by_name)
   select ${moving}, unnest(array['merchants', 'staff', 'shipments', 'dues', 'disputes']), 'ملف.xlsx', '${boss}', 'مدير'`,
  `update merchants set old_number = '900' where id = (select id from merchants where branch_id = ${otherBranch} limit 1)`,
  `insert into opening_rows (opening_id, kind, line, cells, fields) values (${moving}, 'dues', 2, '["900"]',
     '{"merchant":"900","oldNumber":"1","reason":null,"day":"2026-01-01","cash":9000,"fee":1000,"net":8000}')`,
  `insert into opening_counts (opening_id, user_id, user_name, is_courier, counted)
   values (${moving}, '${clerk}', 'محاسب', false, 5000)`,
  `insert into opening_debts (opening_id, user_id, user_name, amount, instalment, reason, paper, added_by)
   values (${moving}, '${courier}', 'مندوب', 9000, 1000, 'سلفة', 'ورقة 1', '${boss}')`,
  `${image("sweep-paper")} insert into opening_papers (opening_id, branch_id, merchant_id, number, photo_id, hash, recorded_by)
   select ${moved}, ${busyBranch}, ${busiest}, '1', id, 'sweep', '${clerk}' from kept`,
  `insert into opening_statements (opening_id, merchant_id, balance, paper_id)
   select ${moved}, ${busiest}, 5000, id from opening_papers`,
  `insert into opening_moves (kind, opening_id, branch_id, merchant_id, amount, reason, prepared_by, prepared_by_name, needs_merchant)
   values ('correction', ${moved}, ${busyBranch}, ${busiest}, -1000, 'خطأ في الملف', '${boss}', 'مدير', true)`,
  `insert into opening_objections (opening_id, merchant_id, case_id, label, said, note)
   select ${moved}, ${busiest}, max(id), 'مبلغ ناقص', 9000, 'عندي ورقة' from cases where merchant_id = ${busiest}`,
  `update cases set kind = 'opening_objection', opening_id = ${moved}
   where id = (select case_id from opening_objections)`,
  `insert into export_files (user_id, user_name, name, query, format, title, filters, state, is_counted,
     has_phones, approver_scope, stored_as, file_name, expires_at)
   values ('${boss}', 'مدير', 'shipments', '{}', 'xlsx', 'شحنات', '', 'ready', false, false, 'company',
     '${ready}', 'شحنات.xlsx', now() + interval '1 day')`,
  // ما يسأل عنه نظام التاجر، وما وصله
  `insert into webhooks (key_id, url, secret, powers, cursor_xact)
   select ${hisKey}, 'https://shop.example.com/hook', 'x', '{}', pg_current_xact_id()
   where not exists (select from webhooks where key_id = ${hisKey})`,
  `insert into api_events (type, merchant_id, mode, data) values ('shipment.status', ${busiest}, 'live', '{}')`,
  `insert into webhook_deliveries (key_id, event_id, status, subject)
   select ${hisKey}, max(id), 'failed', 'x' from api_events where merchant_id = ${busiest}`,
];
for (const sql of ROWS) {
  await owner.query(sql).catch((error: Error) => {
    throw new Error(`${error.message}\n${sql}`);
  });
}
export const filled = { boss, clerk, courier, partnersShop };
