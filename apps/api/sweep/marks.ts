/**
 * يضع علامة لا تتكرر بعد كل اسم وعنوان وملاحظة في الشركة التجريبية. أسماء الناس تتشابه فلا يُعرف
 * منها لمن هي، أما العلامة فتقول من أي جدول وأي عمود خرجت. جدول جديد يدخل الفحص وحده.
 */
import type { Client } from "pg";

const TEXTS = "(name|label|address|note|notes|description|reason|text|answer|title|problem)$";
/** يعرفها كل من يعمل معنا، أو رموز لا كلمات */
const EVERYONES = [
  ...[
    "branches.name",
    "areas.name",
    "regions.name",
    "roles.label",
    "reasons.label",
    "parties.name",
    "price_lists.name",
    "company_limits.set_by_name",
  ],
  ...["message_templates.text", "carrier_statuses.reason", "holidays.name", "official_fees.name"],
  ...[
    "shipments.failure_reason",
    "shipment_events.reason",
    "export_files.name",
    "issued_documents.name",
  ],
];
const MARK = /ZZ(\d{4})Z\d{8}/g;
const columns: string[] = [];

export async function markNames(owner: Client): Promise<void> {
  const { rows } = await owner.query<{ table: string; column: string }>(
    `select c.relname as table, a.attname as column from pg_attribute a
     join pg_class c on c.oid = a.attrelid
     where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
       and not c.relispartition and a.attnum > 0 and not a.attisdropped
       and a.atttypid = 'text'::regtype and a.attgenerated = '' and a.attname ~ $1
     order by 1, 2`,
    [TEXTS],
  );
  await owner.query("create sequence sweep_marks");
  // بلا محفزات: السجل والدفتر لا يقبلان تعديلاً
  await owner.query("set session_replication_role = replica");
  for (const { table, column } of rows) {
    const name = `${table}.${column}`;
    if (EVERYONES.includes(name)) continue;
    const mark = `ZZ${String(columns.length).padStart(4, "0")}Z`;
    columns.push(name);
    // الرموز مثل lost ليست كلمات أحد، ومنها ما تحرس القاعدة قائمته فلا يقبل علامة
    await owner
      .query(
        `update ${table} set ${column} = ${column} || ' ${mark}' || lpad(nextval('sweep_marks')::text, 8, '0')
         where ${column} !~ '^[a-z_.]*$'`,
      )
      .catch((error: { code?: string }) => {
        if (error.code !== "23514") throw error;
      });
  }
  const company = "update merchants set name = regexp_replace(name, ' ZZ\\d{4}Z\\d{8}$', '')";
  await owner.query(`${company} where id in (select merchant_id from carriers)`);
  await owner.query("reset session_replication_role");
}

/** الأعمدة التي خرج منها ما في هذا النص */
export const markedIn = (text: string): string[] => [
  ...new Set([...text.matchAll(MARK)].map(([, index]) => columns[Number(index)] ?? "")),
];
