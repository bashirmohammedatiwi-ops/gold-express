/** شحنة توقفت: يجيب نظام التاجر عنها بلا اتصال ولا انتظار */
import type { GuideSection, GuideWriter } from "./writer.ts";

export const answerSection = ({ say, text, list }: GuideWriter): GuideSection => ({
  id: "answer",
  title: say("شحنة تعثرت: أجب عنها", "A shipment is stuck: answer it"),
  blocks: [
    text(
      'أرسل POST /v1/shipments/{number}/answer ومعه {"answer": "postpone", "date": "2026-12-05"}. يعود {result, shipment}: النتيجة done عُمل به الآن، وwaiting يقرره موظف عندنا.',
      'Send POST /v1/shipments/{number}/answer with {"answer": "postpone", "date": "2026-12-05"}. It answers {result, shipment}: done took effect now, waiting goes to our staff to decide.',
    ),
    list(
      [
        '{"answer": "return"}: ترجع إليك. يقرره موظف، وقد تُحسب أجرة الراجع.',
        '{"answer": "return"}: send it back. Our staff decide, and a return fee may apply.',
      ],
      [
        '{"answer": "call", "result": "new_address", "address": "…"}: اتصلت بالزبون بنفسك وهذا ما قاله. ومثله new_phone مع phone، وnew_date مع date.',
        '{"answer": "call", "result": "new_address", "address": "…"}: you called the customer yourself and this is the outcome. Likewise new_phone with phone and new_date with date.',
      ],
      [
        "refused وnever_ordered: لا يريدها الزبون، فيقرر موظف رجوعها. وno_answer وphone_off نسجلهما ليراهما من يتابعها.",
        "refused and never_ordered: the customer does not want it, so our staff decide on sending it back. no_answer and phone_off are kept for whoever follows it.",
      ],
      [
        "note في كل جواب: كلام لموظفنا، حتى 400 حرف.",
        "note goes with any answer: words for our staff, up to 400 characters.",
      ],
      [
        "قبل أن تعرض الأزرار اقرأ GET للمسار نفسه: لكل جواب way بقيمة now أو staff أو no، ومعه السبب، وأيام التأجيل في from وuntil.",
        "Before you show buttons, read GET on the same path: every answer has a way of now, staff or no with the reason, and from and until give the days.",
      ],
      [
        "الجواب نفسه مرتين لا يُسجل مرتين. وما لم نستلمه بعد تعدّله بـ PATCH.",
        "Sending the same answer twice records it once. Use PATCH for what we have not collected yet.",
      ],
      [
        "بالمفتاح التجريبي تعمل الأجوبة كلها على شحناتك التجريبية.",
        "With a test key every answer works on your test shipments.",
      ],
    ),
  ],
});
