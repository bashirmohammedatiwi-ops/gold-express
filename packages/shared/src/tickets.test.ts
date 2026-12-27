import { describe, expect, test } from "vitest";
import { INITIAL_URGENT_WORDS, ticketPriority, urgentWordIn } from "./tickets.ts";

const priority = (text: string, over: object = {}) =>
  ticketPriority({ topic: "where_is", chosen: null, text, ...over }, INITIAL_URGENT_WORDS);

describe("أولوية التذكرة", () => {
  test.each([
    ["هددني بسكين", "هدد"],
    ["عنده سلاح", "سلاح"],
    ["صار والحادث قرب الجسر", "حادث"],
    ["سُرقت الشحنة، سرقه واضحة", "سرقة"],
    ["هذا تَهْدِيد صريح", "تهديد"],
    ["جاءوا بسلاحهم", "سلاح"],
    ["كانت محادثة طويلة", null],
    ["أين طلبي؟", null],
  ])("«%s»", (text, word) => {
    expect(urgentWordIn(text, INITIAL_URGENT_WORDS)).toBe(word);
  });

  test("أعلى ما قيل هو الأولوية، ولا يخفضها اختيار المرسل", () => {
    expect(priority("أين طلبي")).toBe("normal");
    expect(priority("أين طلبي", { chosen: "urgent" })).toBe("urgent");
    expect(priority("أين طلبي", { topic: "damaged", chosen: "normal" })).toBe("high");
    expect(priority("عنده سلاح", { chosen: "normal" })).toBe("emergency");
  });
});
