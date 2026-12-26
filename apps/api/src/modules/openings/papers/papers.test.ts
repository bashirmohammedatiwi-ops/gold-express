/** كشف التاجر على ورقة: للمراجعة قبل النقل، وللتوقيع بعده */
import { afterAll, beforeAll, expect, test } from "vitest";
import { createNight, LINE, type Night, SHOPS } from "../../../../test/opening-night.ts";
import { actorOf } from "../../../../test/world.ts";
import { statementPaper } from "../../opening-balances/statement-paper.ts";
import { reviewPapers } from "./review-papers.ts";

let n: Night;
beforeAll(async () => {
  n = await createNight();
});
afterAll(() => n.b.close());

const get = (by: string, path: string) => n.b.call(by, "GET", `/api/${path}`);

test("كشف كل تاجر من ملفات الفرع، ثم كشفه الذي يوقّعه بعد النقل بالأرقام نفسها", async () => {
  const id = await n.start();
  await n.upload(id, "dues", [LINE]);
  const { accountant, manager, office } = n.cookies;
  const print = (by: string) => get(by, `openings/${id}/papers`);
  await n.upload(id, "shipments", [
    { oldNumber: "Y-1", merchant: "102" },
    { oldNumber: "Y-2", merchant: "101", cash: 60_000 },
  ]);
  // لا حساب للتاجر بعد، فأسطره مرفوضة
  expect((await print(accountant)).json().code).toBe("files_refused");
  await n.upload(id, "merchants", SHOPS);
  await n.b.must(manager, "POST", `/api/openings/${id}/merchants`);
  const old = { merchant: "101", reason: "سلفة قديمة", net: -25_000 };
  await n.upload(id, "disputes", [old]);

  expect((await print(accountant)).headers["content-type"]).toBe("application/pdf");
  // فيها أرصدة الفرع: لمن رفعها، وللإدارة بعد أن تكتب أرقامها
  expect((await print(manager)).statusCode).toBe(403);
  expect((await print(office)).statusCode).toBe(403);
  const uploader = actorOf("accountant", n.people.accountant.id, { branchId: n.branchId });
  const { papers } = await reviewPapers(n.b.db, uploader, id, { ip: "127.0.0.1", userAgent: "" });
  expect(papers).toMatchObject([
    {
      ...{ merchantName: "تاجر أ", openedAt: null, balance: 200_000 },
      lines: [{ label: "P-1", cash: 205_000, fee: 5_000, net: 200_000 }],
      disputes: [{ label: "سلفة قديمة", net: -25_000 }],
      shipments: [{ oldNumber: "Y-2", recipientName: "أم حسين", cash: 60_000, fee: 5_000 }],
    },
    { merchantName: "تاجر ب", balance: 0, lines: [], shipments: [{ oldNumber: "Y-1" }] },
  ]);

  await n.countBox(id, 0, 0);
  for (const code of ["Y-1", "Y-2"]) await n.scan(code);
  await n.agree(id, { merchants: 175_000, held: 200_000 });
  const merchantId = await n.merchantAt("101");
  const paper = `opening-statements/${merchantId}/paper`;
  expect((await get(manager, paper)).statusCode).toBe(404);
  await n.sign(id);
  await n.approve(id);
  expect((await print(accountant)).statusCode).toBe(409);

  expect((await get(manager, paper)).headers["content-type"]).toBe("application/pdf");
  expect((await get(n.b.cookies.manager, paper)).statusCode).toBe(404);
  const signer = actorOf("branch_manager", n.people.manager.id, { branchId: n.branchId });
  expect(await statementPaper(n.b.db, signer, merchantId)).toMatchObject({
    ...papers[0],
    openedAt: expect.any(String),
    lines: [{ label: "P-1", net: 200_000 }],
    disputes: [{ label: "سلفة قديمة", net: -25_000 }],
  });
  // انتهت بعد النقل، فلا تُطبع مع ما لم ينتهِ
  await n.b.owner.query("update shipments set status = 'delivered' where old_number = 'Y-2'");
  expect((await statementPaper(n.b.db, signer, merchantId)).shipments).toEqual([]);
  // من لا رصيد له لا يوقّع على شيء
  expect(
    (await get(manager, `opening-statements/${await n.merchantAt("102")}/paper`)).statusCode,
  ).toBe(404);
});
