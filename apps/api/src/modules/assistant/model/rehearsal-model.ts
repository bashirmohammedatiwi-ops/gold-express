/**
 * نموذج التدريب: قواعد ثابتة بدل الذكاء، فتُجرب الشاشات والتأكيد والتذاكر بلا حساب عند مزود.
 * لا يفهم إلا ما هنا، ولا يعمل في سيرفر حقيقي.
 */
import { addDays, isoDayOf } from "@dahab/shared";
import type { LanguageModel, Reading, Talk } from "./language-model.ts";

const NUMBER = /\d{9,}/;
const has = (text: string, words: string): boolean => new RegExp(words).test(text);

export class RehearsalModel implements LanguageModel {
  readonly isRehearsal = true;

  async talk({ said, situation, use }: Talk): Promise<string> {
    const text = said.at(-1)?.text ?? "";
    const topic = topicIn(text);
    const number = (NUMBER.exec(text) ?? NUMBER.exec(situation))?.[0];
    if (topic) {
      await use("call_employee", { topic, number: number ?? null, summary: text });
      return "وصل طلبك موظفاً عندنا، ويرد عليك من هنا.";
    }
    if (!number) return "أي شحنة تقصد؟ اكتب رقمها أو اسم الزبون.";
    if (has(text, "مبلغ|سعر")) {
      await use("open_screen", { screen: "amount", number });
      return "المبلغ تغيّره من شاشته، وفتحتها لك.";
    }
    const change = changeIn(text);
    if (!change) {
      await use("show_shipment", { number });
      return "هذه حال شحنتك الآن.";
    }
    await use("show_shipment", { number });
    await use("prepare_change", { number, ...change });
    return "راجع التغيير، ثم أكده.";
  }

  async read<T>({ text, shape }: Reading<T>): Promise<T> {
    const topic = topicIn(text) ?? (has(text, "وين|أين|متى تصل") ? "where_is" : "other");
    return shape.parse({
      path: topic === "where_is" ? "facts" : "person",
      topic,
      priority: "normal",
      summary: "ملخص تدريب: اقرأ النص الأصلي بجانبه.",
      nextStep: topic === "where_is" ? null : "اتصل بصاحبها واسأله عما حدث.",
      reply: topic === "other" ? "وصلنا طلبك، ونعود إليك اليوم." : null,
      change: null,
    });
  }
}

function topicIn(text: string) {
  if (has(text, "مكسور|تالف|تعويض|ناقص")) return "damaged";
  if (has(text, "ضاع|مفقود")) return "lost";
  if (has(text, "شكوى|غلط علي")) return "complaint";
  return has(text, "موظف") ? "other" : null;
}

function changeIn(text: string): { kind: string; value: string | null } | null {
  if (has(text, "باجر|باچر|غد|أجّل|أجل|اجل")) {
    return { kind: "date", value: addDays(isoDayOf(new Date()), 1) };
  }
  const [, address] = /العنوان\s*:?\s*(.{3,})/.exec(text) ?? [];
  if (address) return { kind: "address", value: address };
  return has(text, "ألغ|الغ|وقف") ? { kind: "cancel", value: null } : null;
}
