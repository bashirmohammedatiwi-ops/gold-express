/**
 * يوم عمل عشوائي بالمال: أشخاص مختلفون يفعلون ما تسمح به الشاشات، ومرة يضغطون مرتين،
 * ومرة يسبقهم غيرهم، ومرة يطلبون ما ليس لهم. البذرة نفسها تعيد الخطوات نفسها.
 *
 * ما في كل صندوق وجيب محسوب هنا من الطلبات الناجحة وحدها، ثم يُقارن بالدفتر. فلا يكفي أن
 * يتساوى الدفتر مع نفسه: يجب أن يساوي نقداً يمكن عدّه باليد.
 */
import { notesOf } from "@dahab/shared";
import { advance } from "./advances.ts";
import { checkBox, closeBranch } from "./boxes.ts";
import { carrierNews, settleCarrier, toCarrier } from "./carrier.ts";
import { openCase, stepCharge } from "./cases.ts";
import { compareCash, compareLedger, sealOf } from "./checks.ts";
import { cleanBooks } from "./clean-books.ts";
import { type Company, openCompany } from "./company.ts";
import { countCourier, counted, inPocket } from "./courier-cash.ts";
import { type Answer, boxOf, type Request, type Step } from "./parts.ts";
import { newPayout, spend, stepPayout } from "./payouts.ts";
import {
  agree,
  closeDay,
  deliver,
  endDay,
  fail,
  goOut,
  lose,
  newParcels,
  returned,
  takeBack,
  undo,
} from "./shipments.ts";
import { newTransfer, stepTransfer } from "./transfers.ts";
import { newWalk, type Walk } from "./walk.ts";

/** ما يعمله النظام وحده كل دقيقة أو ساعة */
const clock: Step = async ({ w, roll }) => {
  await w.app.background.runNow(
    roll.pick(["advances", "advance_days", "charge_deadlines", "case_deadlines", "case_days"]),
  );
  return null;
};

const STEPS: [weight: number, step: Step][] = [
  [9, newParcels],
  [9, goOut],
  [36, deliver],
  [6, fail],
  [5, agree],
  [8, undo],
  [4, takeBack],
  [6, closeDay],
  [14, countCourier],
  [3, returned],
  [2, lose],
  [6, spend],
  [6, newPayout],
  [18, stepPayout],
  [3, newTransfer],
  [16, stepTransfer],
  [8, checkBox],
  [14, openCase],
  [8, stepCharge],
  [6, advance],
  [3, toCarrier],
  [5, carrierNews],
  [3, settleCarrier],
  [1, closeBranch],
  [4, clock],
];
const weights = STEPS.reduce((sum, [weight]) => sum + weight, 0);
const anyStep = ({ roll }: Walk): Step => {
  let left = roll.below(weights);
  for (const [weight, step] of STEPS) {
    left -= weight;
    if (left < 0) return step;
  }
  return deliver;
};

export async function createMoneyWalk() {
  const company = await openCompany();
  const sealed = await sealOf(company);
  return {
    start: (seed: number) => start(company, sealed, seed),
    close: () => company.w.close(),
  };
}

/** خطوات بذرة واحدة، من دفتر نظيف */
async function start(company: Company, sealed: () => Promise<string>, seed: number) {
  const walk = newWalk(company, seed);
  await cleanBooks(walk);
  const { w, roll, cash, move, cashiers, managers, couriers } = walk;
  /** آخر الخطوات، لمن يقرأ لماذا فشلت البذرة */
  const story: string[] = [];
  const counts = { accepted: 0, refused: 0 };

  const send = ({ by, path, body }: Request) => w.call(by.cookie, "POST", `/api/${path}`, body);
  const tell = (attempt: Request, answers: Answer[]) => {
    const codes = answers.map((one) =>
      one.statusCode < 400 ? "ok" : `${one.statusCode} ${one.json().code}`,
    );
    story.push(`${attempt.by.name} ${attempt.path} ${JSON.stringify(attempt.body)} → ${codes}`);
    if (story.length > 40) story.shift();
  };

  async function take(step: Step): Promise<void> {
    const attempt = await step(walk);
    if (!attempt) return;
    const isTwice = !attempt.isForbidden && roll.chance(0.12);
    const before = await sealed();
    const answers = isTwice
      ? await Promise.all([send(attempt), send(attempt)])
      : [await send(attempt)];
    tell(attempt, answers);
    const broken = answers.find(({ statusCode }) => statusCode >= 500);
    if (broken) throw new Error(`${attempt.path}: ${broken.body}`);
    const accepted = answers.find(({ statusCode }) => statusCode < 400);
    counts[accepted ? "accepted" : "refused"] += 1;
    if (!accepted) {
      // ما يُخصم للسلفة من الشحنات يُحفظ قبل خطوتها عمداً، ولو رُفضت الخطوة
      if (!attempt.path.startsWith("advances/") && (await sealed()) !== before)
        throw new Error(`${attempt.path} was refused and still changed something`);
      return;
    }
    if (attempt.isForbidden) throw new Error(`${attempt.path} should have been refused`);
    for (const [place, change] of (await attempt.moves?.(accepted)) ?? []) move(place, change);
  }

  /** كما ينتهي يوم الفرع: كل مندوب يُعدّ نقده، ثم كل صندوق، ثم يُقفل. ومن بقي عنده شيء يوقفه */
  async function finishDay(): Promise<void> {
    for (const courier of couriers) {
      await endDay(walk, courier);
      const by = roll.pick(cashiers);
      await take(async () => ({
        ...{ by, path: `couriers/${courier.id}/cash-counts`, moves: () => counted(walk) },
        body: { notes: notesOf(await inPocket(walk, courier)) },
      }));
    }
    for (const by of [...cashiers, ...managers]) {
      const amount = cash.get(boxOf(by.branchId, by.id));
      if (amount !== undefined)
        await take(async () => ({ by, path: "box-checks", body: { notes: notesOf(amount) } }));
    }
    await take(closeBranch);
  }

  return {
    story,
    counts,
    async walk(steps: number): Promise<void> {
      for (let i = 0; i < steps; i += 1) {
        await take(anyStep(walk));
        const wrong = await compareCash(walk);
        if (wrong.length > 0) throw new Error(wrong.join("\n"));
      }
      const wrong = await compareLedger(walk);
      if (wrong.length > 0) throw new Error(wrong.join("\n"));
    },
    /** يوم جديد: من أُقفل نقده يخرج مرة ثانية */
    nextDay: async () => {
      if (roll.chance(0.6)) await finishDay();
      await w.passDays(1);
      // اليوم المقفل لا يُعدّل، فيُرفع قيده ليصير يوم أمس
      await w.owner.query(`alter table branch_closings disable trigger branch_closings_no_change;
        update branch_closings set day = day - 10000;
        update branch_closings set day = day + 9999, closed_at = closed_at - interval '1 day';
        alter table branch_closings enable trigger branch_closings_no_change`);
    },
  };
}
