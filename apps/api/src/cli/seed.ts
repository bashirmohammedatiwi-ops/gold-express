/** بيانات وهمية للتجربة فقط. الأسماء والأرقام مخترعة */
import type { Governorate, Role, Scope } from "@dahab/shared";
import { Db } from "../db/client.ts";
import { branches, regions, users } from "../db/schema/index.ts";
import { hashPassword } from "../lib/crypto.ts";
import { requireEnv } from "./env.ts";

if (process.env.NODE_ENV === "production") throw new Error("seed is for development only");

export const DEMO_PASSWORD = "dahab-demo-2026";

const REGIONS = ["إقليم الوسط", "إقليم الفرات الأوسط", "إقليم الجنوب", "إقليم الشمال"];
const BRANCHES: [code: string, name: string, governorate: Governorate, region: number][] = [
  ["KRK", "فرع بغداد الكرخ", "baghdad", 0],
  ["RSF", "فرع بغداد الرصافة", "baghdad", 0],
  ["DYL", "فرع ديالى", "diyala", 0],
  ["ANB", "فرع الأنبار", "anbar", 0],
  ["SLD", "فرع صلاح الدين", "salahaddin", 0],
  ["WST", "فرع واسط", "wasit", 0],
  ["NJF", "فرع النجف", "najaf", 1],
  ["KRB", "فرع كربلاء", "karbala", 1],
  ["BBL", "فرع بابل", "babil", 1],
  ["QDS", "فرع القادسية", "qadisiyah", 1],
  ["MTN", "فرع المثنى", "muthanna", 1],
  ["BSR", "فرع البصرة", "basra", 2],
  ["DQR", "فرع ذي قار", "dhiqar", 2],
  ["MYS", "فرع ميسان", "maysan", 2],
  ["MSL", "فرع الموصل", "nineveh", 3],
  ["KRQ", "فرع كركوك", "kirkuk", 3],
  ["EBL", "فرع أربيل", "erbil", 3],
  ["SLM", "فرع السليمانية", "sulaymaniyah", 3],
];
const FIRST = ["علي", "حسين", "زينب", "مصطفى", "نور", "كرار", "سارة", "أحمد", "مريم", "ياسر"];
const MIDDLE = ["جاسم", "كاظم", "عبد الله", "ستار", "فاضل", "ناصر", "رحيم"];
const LAST = ["الساعدي", "الجبوري", "الخفاجي", "التميمي", "العبيدي", "الزيدي", "الحسني", "الدليمي"];

const db = new Db(requireEnv("DATABASE_URL"));
const passwordHash = await hashPassword(DEMO_PASSWORD);

let counter = 0;
function person(
  role: Role,
  scope: Scope,
  place: { regionId?: number; branchId?: number },
  phone?: string,
) {
  const n = counter++;
  return {
    fullName: `${FIRST[n % FIRST.length]} ${MIDDLE[n % MIDDLE.length]} ${LAST[n % LAST.length]}`,
    phone: phone ?? `0779${String(1_000_000 + n)}`,
    passwordHash,
    mustChangePassword: false,
    role,
    scope,
    ...place,
  };
}

await db.asSystem(async (tx) => {
  const regionRows = await tx
    .insert(regions)
    .values(REGIONS.map((name) => ({ name })))
    .returning();
  const branchRows = await tx
    .insert(branches)
    .values(
      BRANCHES.map(([code, name, governorate, region]) => ({
        code,
        name,
        governorate,
        regionId: regionRows[region]?.id ?? null,
      })),
    )
    .returning();
  const najaf = branchRows.find((b) => b.code === "NJF");
  const euphrates = regionRows[1];
  if (!najaf || !euphrates) throw new Error("seed data is incomplete");

  const rows = [
    person("hq_admin", "company", {}, "07700000001"),
    person("region_manager", "region", { regionId: euphrates.id }, "07700000002"),
    person("branch_manager", "branch", { branchId: najaf.id }, "07700000003"),
    person("operations", "branch", { branchId: najaf.id }, "07700000004"),
    person("auditor", "company", {}, "07700000005"),
    person("courier", "branch", { branchId: najaf.id }, "07700000006"),
    person("partner", "company", {}),
    person("support", "company", {}),
  ];
  for (const branch of branchRows) {
    const place = { branchId: branch.id };
    // فرع واحد بلا مدير حتى يظهر التنبيه في الرئيسية
    if (branch.id !== najaf.id && branch.code !== "MYS") {
      rows.push(person("branch_manager", "branch", place));
    }
    rows.push(person("accountant", "branch", place), person("operations", "branch", place));
    rows.push(person("support", "branch", place), person("merchant", "branch", place));
    for (let i = 0; i < 6; i++) rows.push(person("courier", "branch", place));
  }
  await tx.insert(users).values(rows);
});
await db.close();
console.log(`demo accounts 07700000001 to 07700000006, password: ${DEMO_PASSWORD}`);
