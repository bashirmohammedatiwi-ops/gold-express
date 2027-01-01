import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { askToReduce, decideObjection, movedBranch } from "./opening.ts";
import { Phone } from "./phone.ts";

const SHOP = { name: "متجر ليان", phone: "07811000042" };

test("تاجر انتقل فرعه: يرى كشفه، ويعترض على سطر، وتقبل الإدارة، ثم يصير له كله", async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const moved = await movedBranch(SHOP);

  const owner = await Phone.open(browser, SHOP.phone);
  await owner.signUp();
  await owner.sees("رصيدك من النظام القديم: 160,000");
  await owner.shot("real-old-home");
  await owner.tap("افتح كشفك القديم");
  await owner.sees("Q-1");
  await owner.shot("real-old-open");

  // يكتب، ويتراجع، ثم يكتب من جديد
  const object = async () => {
    await owner.tap(/أجور راجع/);
    await owner.write("كم عليك فعلاً؟", "10000");
    await owner.write("كيف تعرف ذلك؟", "رجعت واحدة فقط");
    await owner.tap("أضفه إلى اعتراضي");
    await owner.sees(/تقول إن الصحيح 10,000/);
  };
  await object();
  await owner.tap(/أجور راجع/);
  await expect(owner.page.getByText(/تقول إن الصحيح/)).toHaveCount(0);
  await object();
  await owner.tap("أرسل اعتراضك");
  await owner.sees("نراجعه");
  await owner.shot("real-old-sent");

  const openAgain = async () => {
    await owner.page.reload();
    await owner.opensTab("المال");
    await owner.tap(/القديم/);
  };
  await decideObjection(moved.decider, 30_000);
  await openAgain();
  await owner.sees("صار 10,000");
  await owner.sees("190,000");
  await owner.sees("راجعنا اعتراضك، وما قبلناه منه دخل رصيدك.");
  await owner.shot("real-old-decided");

  await askToReduce(moved, 20_000);
  await openAgain();
  await owner.sees("نريد أن ننقص 20,000 من رصيدك");
  await owner.tap("أوافق");
  await expect(owner.page.getByText("نريد أن ننقص")).toHaveCount(0);
  await owner.back();
  await owner.sees("170,000");
  await owner.shot("real-old-money");
});
