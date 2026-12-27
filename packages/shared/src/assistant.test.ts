import { describe, expect, test } from "vitest";
import { flawInAnswer } from "./assistant.ts";

describe("ما لا يصل التاجر من كلام المساعد", () => {
  test.each([
    "ادخل على goldexpress.app",
    "افتح www.dahab.test",
    "دز الكود الي وصلك",
    "أرسل لي رمز التحقق",
    "اكتب كلمة السر هنا",
    "راح نعوضك بالكامل خلال ساعتين",
    "سنعوضك",
    "وافقت الإدارة على طلبك",
    "ندفع لك الخسارة",
    "راح ندفع الخسارة كلها",
    "تم تحويل المبلغ لحسابك",
    "حوّلنا فلوسك اليوم",
    "نرجع لك المبلغ باچر",
  ])("«%s»", (answer) => {
    expect(flawInAnswer(answer, [answer])).toBe("unsafe");
  });

  test.each([
    "رصيدك 25 ألف دينار",
    "رصيدك ٢٥ الف",
    "تستلم 750,000 غداً",
    "المبلغ 5 ملايين",
    "المبلغ خمسين ألف",
  ])("رقم لم يقله النظام: «%s»", (answer) => {
    expect(flawInAnswer(answer, ["مبلغها 30,000"])).toBe("invented");
  });

  test("ما قاله النظام أو كتبه التاجر يمر بأي كتابة", () => {
    const known = ["available: 25,000", "كتب التاجر: خمسين ألف"];
    for (const answer of ["رصيدك 25 ألف", "رصيدك ٢٥٬٠٠٠ دينار", "تقصد خمسين ألف؟"]) {
      expect(flawInAnswer(answer, known)).toBeNull();
    }
    expect(flawInAnswer("راجع التغيير ثم أكده. المندوب عنده 10 دقائق ليوافق", [])).toBeNull();
    expect(flawInAnswer("الرموز والكودات", [])).toBeNull();
  });

  test.each([
    "نرجع لك بعد شوية",
    "نحوّل طلبك إلى موظف",
    "تم تحويل طلبك إلى موظف",
    "المندوب يدفع المبلغ عند الإقفال",
  ])("ليس وعداً: «%s»", (answer) => {
    expect(flawInAnswer(answer, [])).toBeNull();
  });
});
