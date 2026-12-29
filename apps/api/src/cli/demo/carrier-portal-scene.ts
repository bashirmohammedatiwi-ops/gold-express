/** شركة توصيل بلا نظام تعمل من بوابتها: شحنات في كل حال، وكشف منها خالف كشفنا في أسطر */
import { randomUUID } from "node:crypto";
import { addDays, isoDayOf, portalSayBody, reconcileRowsQuery } from "@dahab/shared";
import type { z } from "zod";
import { onlyRow } from "../../db/client.ts";
import { carrierUsers } from "../../db/schema/index.ts";
import type { CarrierUser } from "../../lib/carrier-user.ts";
import { hashPassword } from "../../lib/crypto.ts";
import type { FileStore } from "../../lib/file-store.ts";
import { PortalAccounts } from "../../modules/carrier-portal/portal-account.ts";
import { PortalWork } from "../../modules/carrier-portal/portal-work.ts";
import { Reconciliations } from "../../modules/carriers/reconciliation/reconciliation.service.ts";
import { META } from "./actors.ts";
import type { CarrierDesk } from "./carrier-scene.ts";

const COMPANY = { name: "درب النخيل", phone: "07829000014", link: "portal" } as const;
const USERS = [
  { fullName: "حازم نوري", phone: "07829000021", job: "manager" },
  { fullName: "سيف عماد", phone: "07829000022", job: "worker" },
] as const;

/** ما قالته عن كل شحنة استلمتها، بترتيبها */
const SAYINGS: z.input<typeof portalSayBody>[][] = [
  ...[1, 2, 3, 4].map(() => [{ requestId: randomUUID(), saying: "delivered" as const }]),
  [
    {
      ...{ requestId: randomUUID(), saying: "postponed" },
      postponedTo: addDays(isoDayOf(new Date()), 1),
    },
  ],
  [{ requestId: randomUUID(), saying: "failed", reason: "no_answer", note: "اتصلنا ثلاث مرات" }],
  [{ requestId: randomUUID(), saying: "returning" }],
  [
    { requestId: randomUUID(), saying: "returning" },
    { requestId: randomUUID(), saying: "returned" },
  ],
];

export async function addCarrierPortalScene(
  desk: CarrierDesk,
  photos: FileStore,
  password: string,
): Promise<void> {
  const { db, news, najaf } = desk;
  const id = await desk.open(COMPANY, "kirkuk", 1_500_000);
  const [boss, worker] = await db.asSystem(async (tx) => {
    const joined = { passwordHash: await hashPassword(password), joinedAt: new Date() };
    const rows = await tx
      .insert(carrierUsers)
      .values(USERS.map((user) => ({ ...user, ...joined, carrierId: id, addedByName: "الإدارة" })))
      .returning();
    const company = { carrierId: id, carrierName: COMPANY.name, branchId: najaf.id };
    return rows.map(
      (row): CarrierUser => ({
        ...{ id: row.id, fullName: row.fullName, phone: row.phone, job: row.job },
        ...{ ...company, link: "portal", hasStarted: true },
      }),
    );
  });
  if (!boss || !worker) throw new Error("demo data is incomplete");

  const work = new PortalWork(db, news, photos);
  const all = await desk.storedFor("kirkuk", 12);
  const [mine, waiting] = [all.slice(0, 9), all.slice(9)];
  await desk.hand(id, mine);
  await work.receive(worker, mine, META);
  for (const [at, said] of SAYINGS.entries()) {
    for (const one of said) await work.say(worker, mine[at] ?? "", portalSayBody.parse(one), META);
  }
  await desk.hand(id, waiting);
  await addTheirStatement(desk, boss, mine);
}

/** الأول مثلنا، والثاني بمبلغ آخر، والثالث راجع عندها، والرابع ليس في كشفها، وسطر لا نعرفه */
async function addTheirStatement(
  { db, admin }: CarrierDesk,
  boss: CarrierUser,
  mine: readonly string[],
): Promise<void> {
  const accounts = new PortalAccounts(db);
  const today = isoDayOf(new Date());
  const period = { from: today, to: today, covers: "ended" } as const;
  const ours = await accounts.statement(boss, period);
  const cashOf = (number: string | undefined) => ours.find((row) => row.number === number)?.cash;
  const [same, less, back] = mine;
  const file = [
    "رقم الوصل,الحالة,المبلغ,أجرة التوصيل",
    `${same},تم التسليم,${cashOf(same)},4000`,
    `${less},تم التسليم,${(cashOf(less) ?? 0) - 5000},4000`,
    `${back},راجع,0,1000`,
    "88990011,تم التسليم,35000,4000",
  ].join("\n");
  const query = { ...period, requestId: randomUUID(), name: "كشف درب النخيل.csv" };
  const { id } = await accounts.receiveFile(boss, { file: Buffer.from(file), query }, META);
  if (!id) throw new Error("the demo statement was not read");
  // سألناها عن المبلغ الذي اختلف، فينتظر جوابها في بوابتها
  const asked = await accounts.rows(boss, id, reconcileRowsQuery.parse({ search: less }));
  const note = "هل قبض مندوبكم المبلغ كاملاً؟";
  await new Reconciliations(db, { connectorOf: () => null }).follow(
    ...([admin, onlyRow(asked.items).id, { was: "open", step: "asked", note }, META] as const),
  );
}
