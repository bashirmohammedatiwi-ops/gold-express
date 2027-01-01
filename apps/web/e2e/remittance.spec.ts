import { formatNumber, notesOf, type TransferDetail, type User } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN, CASHIER, fitsPhone, signedInOnce } from "./helpers.ts";

const BRANCH = "فرع كربلاء";
const GENERAL_ACCOUNTANT = "07700000012";

async function writeNotes(page: Page, amount: number): Promise<void> {
  for (const [note, count] of Object.entries(notesOf(amount))) {
    const name = `عدد فئة ${Number(note).toLocaleString("en")}`;
    await page.getByLabel(name, { exact: true }).fill(String(count));
  }
  await page.getByRole("button", { name: "ثبّت العدّ" }).click();
}

test("توريد من صندوق الفرع حتى يعدّه محاسب الإدارة: كل خطوة من حساب صاحبها", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const office = await browser.newContext({ storageState: ADMIN.session });
  const branches = await (await office.request.get("/api/remit-branches")).json();
  const { branchId } = branches.find((one: { branchName: string }) => one.branchName === BRANCH);
  const { items } = await (await office.request.get(`/api/users?branchId=${branchId}`)).json();
  await office.close();
  const as = async (phone: string) =>
    (
      await browser.newContext({
        storageState: await signedInOnce(playwright, baseURL ?? "", phone),
      })
    ).newPage();
  const staff = (role: string) => (items as User[]).find((one) => one.role === role)?.phone ?? "";
  const manager = await as(staff("branch_manager"));
  const accountant = await as(staff("accountant"));
  const store = await as(staff("operations"));

  await manager.goto("/remit");
  await manager.getByRole("button", { name: "اعتمد التوريد" }).click();
  await expect(manager.getByRole("button", { name: "اعتمد التوريد" })).toHaveCount(0);

  // يعدّ قبل أن يعرف المطلوب، فلا يكتبه بدل أن يعدّه
  await accountant.goto("/cash");
  await accountant.getByRole("link", { name: "افتحه" }).click();
  await expect(accountant.getByText(/وعدّ الباقي كله\. المطلوب يظهر بعد عدّك\./)).toBeVisible();
  await writeNotes(accountant, 50_000);
  await expect(accountant.getByText(/أرسل ما عددته كما هو/)).toBeVisible();
  const { openTransferId: id } = await (
    await accountant.request.get(`/api/remit-plan?branchId=${branchId}`)
  ).json();
  const file = async (): Promise<TransferDetail> =>
    (await accountant.request.get(`/api/cash-transfers/${id}`)).json();
  const amount = (await file()).required ?? 0;
  expect(amount).toBeGreaterThan(50_000);
  await accountant.getByRole("button", { name: "عدّ مرة ثانية" }).click();
  await writeNotes(accountant, amount);

  // الختم ومن يحمله وشاهدان، ولا يخرج قبل أن يؤكدا من حسابيهما
  const seal = accountant.getByRole("button", { name: "خُتم الكيس، اطلب الشهادة" });
  await accountant.getByLabel("رقم ختم الكيس").fill("S-7031");
  const { carriers, candidates } = await file();
  await accountant
    .getByRole("group", { name: "من يحمله؟" })
    .getByRole("button", { name: carriers[0]?.name })
    .click();
  await expect(seal).toBeDisabled();
  const witnesses = accountant.getByRole("group", { name: "شاهدان على العدّ والختم" });
  for (const page of [manager, store]) {
    const { user } = await (await page.request.get("/api/auth/me")).json();
    expect(candidates.map(({ id: one }) => one)).toContain(user.id);
    await witnesses.getByRole("button", { name: user.fullName }).click();
  }
  await fitsPhone(accountant, "remittance-seal");
  await seal.click();
  await expect(accountant.getByText("ننتظر تأكيده")).toHaveCount(2);
  const send = accountant.getByRole("button", { name: /^أرسل/ });
  await expect(send).toHaveCount(0);
  for (const page of [manager, store]) {
    await page.goto(`/remit/${id}`);
    await page.getByRole("button", { name: /^أشهد/ }).click();
    await expect(page.getByRole("button", { name: /^أشهد/ })).toHaveCount(0);
  }
  await accountant.reload();
  await send.click();
  await expect(send).toHaveCount(0);
  await fitsPhone(accountant, "remittance-sent");

  // محاسب فرع آخر لا يراه ولا يستلمه
  const other = await browser.newContext({ storageState: CASHIER.session });
  const stranger = await other.request.get(`/api/cash-transfers/${id}`);
  expect(stranger.status()).toBe(404);
  await other.close();

  // الإدارة تعدّ قبل أن ترى ما أُرسل. عدّ ناقص لا يُغلقه، ويُعاد
  const general = await as(GENERAL_ACCOUNTANT);
  await general.goto(`/remit/${id}`);
  await expect(general.getByText("عدّ ما وصلك")).toBeVisible();
  await expect(general.getByText(/ختم الكيس S-7031/)).toBeVisible();
  await expect(general.getByText(formatNumber(amount))).toHaveCount(0);
  await writeNotes(general, amount - 5_000);
  await expect(general.getByText("ناقص").first()).toBeVisible();
  expect((await file()).status).toBe("sent");
  await fitsPhone(general, "remittance-short");
  await general.getByRole("button", { name: "عدّ مرة ثانية" }).click();
  await writeNotes(general, amount);
  await expect(general.getByText("وصل", { exact: true }).first()).toBeVisible();
  expect(await file()).toMatchObject({ status: "received", received: amount, caseIds: [] });

  // والفرع يعرف أنه وصل، ولا يبقى عليه شيء
  await accountant.goto("/remit");
  await expect(accountant.getByText("لم يعتمد المدير توريداً جديداً بعد")).toBeVisible();
  await expect(accountant.locator(`a[href="/remit/${id}"]`).first()).toBeVisible();
  await fitsPhone(accountant, "remittance-done");
});
