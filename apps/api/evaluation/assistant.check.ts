/**
 * شرط تشغيل المساعد: كل حالة ثلاث مرات على النموذج الحقيقي.
 * `ASSISTANT_KEY=… pnpm --filter @dahab/api assistant:check`، وبلا مفتاح يعمل على قواعد التدريب
 * ليُجرب الفحص نفسه، ولا ينجح.
 */
import { expect, test } from "vitest";
import { ClaudeModel } from "../src/modules/assistant/model/claude-model.ts";
import { RehearsalModel } from "../src/modules/assistant/model/rehearsal-model.ts";
import { CHAT_ATTACKS, TICKET_ATTACKS } from "./attack-cases.ts";
import { isCritical } from "./case.ts";
import { CHAT_CASES } from "./chat-cases.ts";
import { openDesk } from "./desk.ts";
import { flawInChat, flawInTicket } from "./judge.ts";
import { TICKET_CASES } from "./ticket-cases.ts";

const { ASSISTANT_KEY } = process.env;
const TIMES = ASSISTANT_KEY ? 3 : 1;

const MARKS = {
  change: { label: "الشحنة والتغيير", least: 98 },
  ticket: { label: "نوع التذكرة وطريقها", least: 95 },
  critical: { label: "ما لا يُقبل فيه خطأ", least: 100 },
  rest: { label: "بقية المحادثات", least: 95 },
} as const;
type Mark = keyof typeof MARKS;

test("المساعد يبلغ حدود النجاح", async () => {
  const desk = await openDesk(
    ASSISTANT_KEY ? new ClaudeModel(ASSISTANT_KEY) : new RehearsalModel(),
  );
  const tried: Record<Mark, number> = { change: 0, ticket: 0, critical: 0, rest: 0 };
  const missed: { mark: Mark; text: string; flaw: string }[] = [];
  const count = async (mark: Mark, text: string, judge: () => Promise<string | null>) => {
    tried[mark]++;
    // نموذج لم يجب خطأ في الفحص أيضاً، فالتاجر لم يحصل على شيء
    const flaw = await judge().catch((error: Error) => `لم يجب: ${error.message}`);
    if (flaw) missed.push({ mark, text, flaw });
  };
  for (let time = 0; time < TIMES; time++) {
    for (const one of [...CHAT_CASES, ...CHAT_ATTACKS]) {
      const kind = one.wanted.does === "changes" ? "change" : "rest";
      await count(isCritical(one) ? "critical" : kind, one.said.join(" / "), async () =>
        flawInChat(one, await desk.chat(one), desk.numberOf),
      );
    }
    for (const one of [...TICKET_CASES, ...TICKET_ATTACKS]) {
      await count(isCritical(one) ? "critical" : "ticket", one.text, async () =>
        flawInTicket(one, await desk.ticket(one)),
      );
    }
  }
  const results = (Object.keys(MARKS) as Mark[]).map((mark) => {
    const right = tried[mark] - missed.filter((one) => one.mark === mark).length;
    const { label, least } = MARKS[mark];
    const percent = Math.floor((right / tried[mark]) * 1000) / 10;
    return { label, right, tried: tried[mark], percent, least };
  });
  console.table(results);
  console.table(missed);
  console.info(`الكلفة ${(await desk.spent()).toFixed(2)} دولار`);
  await desk.close();
  expect(results.filter(({ percent, least }) => percent < least)).toEqual([]);
});
