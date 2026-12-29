/** أقاليم الشركة وفروعها وموظفوها. الأسماء والأرقام مخترعة */
import type { Governorate, Scope } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import { branches, regions, stations, users } from "../../db/schema/index.ts";
import { hashPassword } from "../../lib/crypto.ts";
import { employerAt, startOwnership } from "../../lib/parties.ts";
import { createSecrets } from "../../modules/auth/secrets.ts";

const REGIONS = ["إقليم الوسط", "إقليم الفرات الأوسط", "إقليم الجنوب", "إقليم الشمال"];
const BRANCHES: [code: string, name: string, governorate: Governorate, region: number][] = [
  ["BGD", "فرع بغداد", "baghdad", 0],
  ["HLB", "فرع حلبجة", "halabja", 3],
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
/** بلا مدير، حتى يظهر التنبيه في الرئيسية */
const WITHOUT_MANAGER = "MYS";
const COURIERS_PER_BRANCH = 6;

const FIRST = ["علي", "حسين", "زينب", "مصطفى", "نور", "كرار", "سارة", "أحمد", "مريم", "ياسر"];
const MIDDLE = ["جاسم", "كاظم", "عبد الله", "ستار", "فاضل", "ناصر", "رحيم"];
const LAST = ["الساعدي", "الجبوري", "الخفاجي", "التميمي", "العبيدي", "الزيدي", "الحسني", "الدليمي"];

export type DemoBranch = typeof branches.$inferSelect;
export type DemoUser = typeof users.$inferSelect;

export type DemoCompany = Awaited<ReturnType<typeof addCompany>>;

export async function addDemoUser(
  tx: Tx,
  {
    passwordHash,
    ...person
  }: Omit<typeof users.$inferInsert, "employerId"> & { passwordHash: string },
): Promise<DemoUser> {
  const employerId = await employerAt(tx, person.branchId ?? null);
  const [user] = await tx
    .insert(users)
    .values({ ...person, mustChangePassword: false, employerId })
    .returning();
  if (!user) throw new Error("no user row");
  await createSecrets(tx, { userId: user.id, passwordHash });
  return user;
}

export async function addCompany(tx: Tx, password: string) {
  const regionRows = await tx
    .insert(regions)
    .values(REGIONS.map((name) => ({ name })))
    .returning();
  const branchRows = await tx
    .insert(branches)
    .values(
      BRANCHES.map(([code, name, governorate, region], index) => ({
        code,
        name,
        governorate,
        phone: `0781${String(1_000_001 + index)}`,
        regionId: regionRows[region]?.id ?? null,
      })),
    )
    .returning();
  for (const { id } of branchRows) await startOwnership(tx, id);
  const branchOf = (code: string): DemoBranch => {
    const branch = branchRows.find((row) => row.code === code);
    if (!branch) throw new Error(`no demo branch ${code}`);
    return branch;
  };
  const najaf = { branchId: branchOf("NJF").id };
  await tx.insert(stations).values([
    { ...najaf, name: "نقطة الكوفة", kind: "pickup_point", address: "قرب جسر الكوفة" },
    { ...najaf, name: "نقطة حي الأمير", kind: "pickup_point", address: "شارع الروان" },
    // محطتان داخل فرع واحد: لكل منهما موظفوها ومخزونها، والصندوق والتسوية للفرع
    { branchId: branchOf("BGD").id, name: "الكرخ", kind: "hub", address: "قرب المنصور" },
    { branchId: branchOf("BGD").id, name: "الرصافة", kind: "hub", address: "قرب الكرادة" },
  ]);

  const passwordHash = await hashPassword(password);
  let count = 0;
  const addUser = async (
    role: string,
    scope: Scope,
    place: { regionId?: number | null; branchId?: number } = {},
    phone?: string,
  ): Promise<DemoUser> => {
    const n = count++;
    return addDemoUser(tx, {
      fullName: `${FIRST[n % FIRST.length]} ${MIDDLE[n % MIDDLE.length]} ${LAST[n % LAST.length]}`,
      phone: phone ?? `0779${String(1_000_000 + n)}`,
      ...{ role, scope, passwordHash, ...place },
    });
  };

  const admin = await addUser("hq_admin", "company", {}, "07700000001");
  const euphrates = { regionId: branchOf("NJF").regionId };
  await addUser("region_manager", "region", euphrates, "07700000002");
  const najafManager = await addUser("branch_manager", "branch", najaf, "07700000003");
  await addUser("operations", "branch", najaf, "07700000004");
  await addUser("auditor", "company", {}, "07700000005");
  const najafCourier = await addUser("courier", "branch", najaf, "07700000006");
  const najafCashier = await addUser("accountant", "branch", najaf, "07700000007");
  const treasurer = await addUser("accountant", "company", {}, "07700000008");
  const najafSupervisor = await addUser("supervisor", "branch", najaf, "07700000009");
  await addUser("support", "company");
  let najafSupport: DemoUser | undefined;
  for (const branch of branchRows) {
    const place = { branchId: branch.id };
    if (branch.id !== najaf.branchId && branch.code !== WITHOUT_MANAGER) {
      await addUser("branch_manager", "branch", place);
    }
    await addUser("accountant", "branch", place);
    await addUser("operations", "branch", place);
    const support = await addUser(
      "support",
      "branch",
      place,
      branch.id === najaf.branchId ? "07700000010" : undefined,
    );
    if (branch.id === najaf.branchId) najafSupport = support;
    for (let i = 0; i < COURIERS_PER_BRANCH; i++) await addUser("courier", "branch", place);
  }
  if (!najafSupport) throw new Error("no support in Najaf");
  // بعد الكل: ترتيب من قبلهم يعطي هواتفهم وأسماءهم
  await addUser("general_accountant", "company", {}, "07700000012");
  await addUser("data_entry", "branch", najaf, "07700000013");
  await addUser("executive", "company", {}, "07700000014");
  await addUser("executive", "region", euphrates, "07700000015");
  const people = {
    admin,
    treasurer,
    najafManager,
    najafSupervisor,
    najafCashier,
    najafCourier,
    najafSupport,
  };
  return { branches: branchRows, najaf: branchOf("NJF"), people };
}
