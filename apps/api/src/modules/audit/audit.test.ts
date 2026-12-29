/** البحث في سجل التغييرات: بالأيام، والشحنة، وما تغيّر، والموظف، والفعل */
import { AUDIT_AMOUNT_HIDDEN, type AuditEntry, type AuditList } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork, inDays } from "../../../test/branch-work.ts";
import { rowsRead } from "../../../test/rows-read.ts";
import { actorOf, type Person } from "../../../test/world.ts";
import { auditEntries, auditTerms } from "../../db/schema/index.ts";

let w: BranchWork;
let admin: string;
let najaf: string;
let clerk: Person;

beforeAll(async () => {
  w = await createBranchWork();
  admin = w.cookies.admin;
  clerk = await w.addPerson("operations", "branch", { branchId: w.najaf.id });
  najaf = await w.signIn(clerk);
});
afterAll(() => w.close());

const search = async (query: string, cookie = admin): Promise<AuditEntry[]> =>
  (await w.must<AuditList>(cookie, "GET", `/api/audit?${query}`)).items;
const edit = (number: string, body: object, cookie = najaf) =>
  w.must(cookie, "PATCH", `/api/shipments/${number}`, body);
const field = (name: string) => `field=${encodeURIComponent(name)}`;
/** سطر قديم كأنه كُتب يومها. السجل لا يُعدّل، فيُكتب بتاريخه */
const written = (at: string, over: { count?: number; label?: string } = {}) =>
  w.owner.query(
    `insert into audit_log (at, actor_name, action, entity_label, after, branch_id)
     select $1::timestamptz, 'موظف قديم', 'holiday.added', $2 || n, '{"day": "2025-03-21"}', $3
     from generate_series(1, $4::int) n`,
    [at, over.label ?? "عطلة ", w.najaf.id, over.count ?? 1],
  );

describe("ما يُبحث به", () => {
  test("رقم الشحنة يجد من عدّلها وماذا كان، ولا يجد غيرها", async () => {
    const [number, other] = [await w.create(), await w.create()];
    await edit(number, { address: "حي السعد، قرب المدرسة" });
    await edit(other, { address: "شارع الكوفة" });
    const found = await search(`number=${number}`);
    expect(found).toMatchObject([
      {
        action: "shipment.edited",
        actorName: `operations ${clerk.phone}`,
        entityLabel: number,
        before: { address: "قرب الجسر" },
        after: { address: "حي السعد، قرب المدرسة" },
      },
    ]);
    const refused = await w.call(admin, "GET", "/api/audit?number=1000000001");
    expect(refused.statusCode).toBe(422);
    // ما لم يغيّر شيئاً لا يُكتب
    await edit(number, { address: "حي السعد، قرب المدرسة" });
    expect(await search(`number=${number}`)).toHaveLength(1);
  });

  test("رقم الشحنة يُقرأ من فهرسه وحده، ولو كان السجل ملايين", async () => {
    const number = "1099999999";
    await written("2025-03-01", { count: 200 });
    await written("2025-03-02", { label: `${number} ` });
    const region = await w.addPerson("region_manager", "region", { regionId: w.south.id });
    const asker = actorOf("region_manager", region.id, { scope: "region", regionId: w.south.id });
    const read = await w.db.asActor(asker, (tx) =>
      rowsRead(tx, "audit_log_other", async () => {
        const found = await tx
          .select({ label: auditEntries.entityLabel })
          .from(auditEntries)
          .where(sql`${auditTerms(auditEntries)} && ${sql.param([number])}::text[]`);
        expect(found).toEqual([{ label: `${number} 1` }]);
      }),
    );
    expect(read).toBeLessThan(10);
  });

  test("ما تغيّر باسمه الذي يقرؤه الناس، ومعه الموظف والفعل", async () => {
    const number = await w.create();
    await edit(number, { recipientName: "أبو علي" });
    const named = await search(`${field("اسم الزبون")}&userId=${clerk.id}`);
    expect(named.map(({ entityLabel }) => entityLabel)).toEqual([number]);
    expect(await search(`${field("الراتب")}&userId=${clerk.id}`)).toEqual([]);
    const edits = await search(`action=shipment.edited&userId=${clerk.id}`);
    expect(edits.length).toBeGreaterThan(0);
    expect(edits.every(({ action }) => action === "shipment.edited")).toBe(true);
    // النوع كله، والفعل الواحد منه
    const all = await search("group=shipment");
    expect(all.length).toBeGreaterThanOrEqual(edits.length);
    expect((await w.call(admin, "GET", "/api/audit?action=nothing")).statusCode).toBe(422);
  });

  test("اليومان داخلان في المدة، بتوقيت بغداد", async () => {
    // قبل منتصف ليل بغداد بدقيقة، وبعده بدقيقة
    await written("2025-03-20T20:59:00Z", { label: "آخر الخميس " });
    await written("2025-03-20T21:01:00Z", { label: "أول الجمعة " });
    const labels = async (query: string) =>
      (await search(query)).map(({ entityLabel }) => entityLabel);
    expect(await labels("from=2025-03-20&to=2025-03-20")).toEqual(["آخر الخميس 1"]);
    expect(await labels("from=2025-03-21&to=2025-03-21")).toEqual(["أول الجمعة 1"]);
    expect(await labels("from=2025-03-20&to=2025-03-21")).toEqual(["أول الجمعة 1", "آخر الخميس 1"]);
    expect(await labels(`from=${inDays(1)}`)).toEqual([]);
  });

  test("سطور كُتبت في اللحظة نفسها لا يضيع منها سطر بين صفحتين ولا يتكرر", async () => {
    await written("2025-04-01T09:00:00Z", { count: 130, label: "دفعة " });
    const seen: string[] = [];
    let cursor: number | null = null;
    do {
      const url = `/api/audit?from=2025-04-01&to=2025-04-01${cursor ? `&cursor=${cursor}` : ""}`;
      const page: AuditList = await w.must<AuditList>(admin, "GET", url);
      seen.push(...page.items.map(({ entityLabel }) => entityLabel ?? ""));
      cursor = page.nextCursor;
    } while (cursor !== null);
    expect(seen).toHaveLength(130);
    expect(new Set(seen).size).toBe(130);
  });
});

describe("ما لا يظهر لكل قارئ", () => {
  test("من يشهد على نقد المندوب لا يعرف المبلغ من السجل، والإدارة تراه", async () => {
    const number = await w.create();
    await edit(number, { codAmount: 65_000 });
    const [shown] = await search(`number=${number}`);
    expect(shown).toMatchObject({ before: { codAmount: 50_000 }, after: { codAmount: 65_000 } });
    const manager = await w.signIn(
      await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
    );
    const [hidden] = await search(`number=${number}`, manager);
    expect(hidden).toMatchObject({
      before: { codAmount: AUDIT_AMOUNT_HIDDEN },
      after: { codAmount: AUDIT_AMOUNT_HIDDEN },
    });
    const file = await w.call(manager, "GET", `/api/exports/audit?format=xlsx&number=${number}`);
    expect(file.statusCode).toBe(200);
  });

  test("كل واحد في مكانه، ومن ليست له الصلاحية لا يفتحه", async () => {
    const number = await w.create();
    await edit(number, { notes: "بعد العصر" });
    expect(await search(`number=${number}`, w.cookies.mosulManager)).toEqual([]);
    expect((await w.call(najaf, "GET", "/api/audit")).statusCode).toBe(403);
  });
});
