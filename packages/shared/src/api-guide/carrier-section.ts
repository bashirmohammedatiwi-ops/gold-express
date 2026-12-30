import { STATEMENT_LIMITS } from "../carrier-statement.ts";
import { MOST_CARRIER_UPDATES } from "../contracts/carrier-api.ts";
import type { GuideSection, GuideWriter } from "./writer.ts";

/** شركة توصيل تأخذ شحناتنا ونظامها يتصل بنا. حسابها تفتحه الإدارة العامة باتفاق */
export function carrierSection({ say, text, list, codes }: GuideWriter): GuideSection {
  return {
    id: "carriers",
    title: say("شركات التوصيل", "Delivery companies"),
    blocks: [
      text(
        "شركة نسلّمها شحنات في محافظات توصل إليها. تقرأ ما سلّمناها، وترسل إلينا ما حدث له، بالمفتاح الحقيقي لحسابها.",
        "A company we hand shipments to, in provinces it serves. It reads what we gave it and sends us what happened, with the live key of its account.",
      ),
      list(
        [
          "عند التسليم اقرأ GET /v1/carrier/parcels?state=waiting وطابق العدد. الشحنة بعهدتنا حتى تؤكدها بحالة received، ثم تصير بعهدتكم.",
          "At handover read GET /v1/carrier/parcels?state=waiting and match the count. A shipment stays in our custody until you confirm it with the status received. Then it is in yours.",
        ],
        [
          "أرسل مع التأكيد رقمها عندكم في your_number، فنمسح ملصقكم أو ملصقنا.",
          "Send your own number in your_number with the confirmation, so either label can be scanned at our side.",
        ],
        [
          `أرسل كل تغيّر إلى POST /v1/carrier/updates، وحتى ${MOST_CARRIER_UPDATES} معاً: {"updates": [{"id", "number", "status", "at"}]}. إذا انقطع الاتصال أرسلها نفسها: ما وصل يعود repeated.`,
          `Send every change to POST /v1/carrier/updates, up to ${MOST_CARRIER_UPDATES} at once: {"updates": [{"id", "number", "status", "at"}]}. If the connection drops send the same again: what we have answers repeated.`,
        ],
        [
          "مع delivered أرسل amount، وهو ما قبضتموه. إذا خالف مبلغنا يقف سطر الشحنة وحده في الحساب حتى نحسمه معاً.",
          "With delivered send amount, the cash you collected. If it differs from ours, only that line waits in the account until we settle it together.",
        ],
        [
          "الراجعة تبقى بعهدتكم حتى نستلمها في مخزننا، ولو أرسلتم returned.",
          "A returned shipment stays in your custody until our warehouse receives it, even after you send returned.",
        ],
        [
          "إذا أخذ الزبون قسماً منها أرسلوا partial ومعه amount، واسألونا قبلها ليوافق صاحبها على المبلغ. وما رجع بعدها أرسلوا أخباره برقمها نفسه.",
          "If the customer takes part of it, send partial with amount, and ask us first so its owner agrees to the price. News about what came back uses the same number.",
        ],
        [
          "return_it تعني أن صاحبها أوقفها: أعيدوها ولا تسلّموها.",
          "return_it means its owner stopped it: bring it back and do not deliver it.",
        ],
      ),
      codes({
        received: { ar: "استلمتموها منا", en: "You received it from us" },
        moving: { ar: "تنتقل بين فروعكم", en: "Moving between your branches" },
        out: { ar: "خرجت للتوصيل", en: "Out for delivery" },
        "failed.no_answer": {
          ar: "تعذر التسليم، وبعد النقطة سبب من جدول أسباب التعثر",
          en: "A failed attempt. After the dot comes a reason from the failure table",
        },
        postponed: { ar: "تأجلت إلى postponed_to", en: "Postponed to postponed_to" },
        delivered: { ar: "سُلّمت", en: "Delivered" },
        partial: { ar: "سُلّم قسم منها", en: "Part of it was delivered" },
        returning: { ar: "راجعة إلينا", en: "On its way back to us" },
        returned: { ar: "أعدتموها إلينا", en: "You brought it back to us" },
        lost: { ar: "ضاعت أو تلفت", en: "Lost or damaged" },
      }),
      text(
        "الجواب لكل خبر وحده: applied طُبق، وrefused لا يمكن أن يحدث ومعه السبب، وunknown حالة لا نعرفها، وnot_found ليست مما سلّمناكم.",
        "Each update gets its own answer: applied, refused with the reason when it cannot happen, unknown for a status we do not know, not_found when we did not give you that shipment.",
      ),
      text(
        `قبل التسوية أرسل كشفكم لأي فترة إلى POST /v1/carrier/statements، وحتى ${STATEMENT_LIMITS.rows} شحنة: {"id", "from", "to", "items": [{"number", "status", "amount", "fee"}]}. يعود ما لا يتطابق وسببه، ويراه موظفنا معكم. لا يغيّر الكشف حالة ولا مالاً.`,
        `Before settling, send your statement for any period to POST /v1/carrier/statements, up to ${STATEMENT_LIMITS.rows} shipments: {"id", "from", "to", "items": [{"number", "status", "amount", "fee"}]}. The answer lists what does not match and why, and our staff see the same list. A statement changes no status and no money.`,
      ),
    ],
  };
}
