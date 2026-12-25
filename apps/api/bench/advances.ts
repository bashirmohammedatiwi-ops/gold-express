/** السلفة وهي مفتوحة لكل التجار: شاشاتها، وما تفعله كل دقيقة وكل يوم */
import { advanceClock, checkAdvances } from "../src/modules/advances/advance-clock.ts";
import { db, measure, OPEN, owner, PAGE, record, signIn, timed } from "./harness.ts";

const BRANCH = 100;
/** أول تشغيل يجد مال كل التجار معاً. بعده لا يجد إلا ما وصل في دقيقة */
const FIRST_RUN = 5 * 60_000;
const EACH_MINUTE = 10_000;

export async function measureAdvances() {
  const company = await signIn("role = 'hq_admin'");
  const manager = await signIn(`role = 'branch_manager' and branch_id = ${BRANCH}`);
  const { rows } = await owner.query<{ id: number }>(
    "select merchant_id as id from advances where branch_id = $1 group by 1 limit 40",
    [BRANCH],
  );
  await measure("سلف يسددها التجار، كل الشركة", PAGE, company, ["/api/advances?view=open"]);
  await measure("سلف انتهت، كل الشركة", PAGE, company, ["/api/advances?view=done"]);
  await measure("حد الشركة وما مُنح منه", PAGE, company, ["/api/advance-limit"]);
  await measure(
    "سلفة تاجر وسقفه",
    OPEN,
    manager,
    rows.map(({ id }) => `/api/merchants/${id}/advance`),
  );
  record("خصم السلف، أول تشغيل", FIRST_RUN, [await timed(() => advanceClock(db))]);
  record("خصم السلف، كل دقيقة", EACH_MINUTE, [await timed(() => advanceClock(db))]);
  record("مقارنة السلف بسقفها، كل يوم", FIRST_RUN, [await timed(() => checkAdvances(db))]);
}
