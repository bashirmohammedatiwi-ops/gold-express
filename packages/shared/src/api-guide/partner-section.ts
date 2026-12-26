import { MERCHANT_HEADER, PARTNER_LIMITS } from "../partners.ts";
import type { GuideSection, GuideWriter } from "./writer.ts";

/** لمنصة أو سوق فيه تجار كثيرون. حسابها تفتحه الإدارة العامة باتفاق */
export function partnerSection({ say, text, list }: GuideWriter, origin: string): GuideSection {
  return {
    id: "partners",
    title: say("المنصات والأسواق", "Platforms and marketplaces"),
    blocks: [
      text(
        "منصة فيها تجار كثيرون تعمل باسمهم كلهم بمفتاح واحد. يفتح لها حساب الشريك موظفنا بعد الاتفاق، ثم تنشئ مفتاحها كأي حساب، لكل المتاجر.",
        "A platform with many merchants works for all of them with one key. Our staff open the partner account once we agree. Then you create its key like any account, for all stores.",
      ),
      list(
        [
          'أضف التاجر مرة: POST /v1/merchants ومعه {"reference", "name", "phone", "province", "area", "address"}. الجديد حالته active ويعمل فوراً.',
          'Add a merchant once: POST /v1/merchants with {"reference", "name", "phone", "province", "area", "address"}. A new one is active at once.',
        ],
        [
          "من له حساب عندنا تعود حالته waiting ومعها id فارغ، حتى يوافق صاحبه من تطبيقه. يصلك merchant.updated عند جوابه، أو اقرأ GET /v1/merchants?reference=.",
          "One who already has an account comes back as waiting with an empty id, until its owner agrees in our app. You get merchant.updated when they answer, or read GET /v1/merchants?reference=.",
        ],
        [
          `بعدها أرسل رقمه مع كل طلب باسمه: ${MERCHANT_HEADER}: 5021. كل المسارات في هذا الدليل تعمل كما هي.`,
          `From then on send its id with every request made for it: ${MERCHANT_HEADER}: 5021. Every path in this guide works as it is.`,
        ],
        [
          "بلا هذه الترويسة يعمل الطلب باسم حسابك أنت. ورقم حسابك فيها يعود unknown_merchant.",
          "Without that header the request works for your own account. Your own id in it answers unknown_merchant.",
        ],
        [
          "إشعارات كل تجارك تصل عنوانك الواحد، وفي كل منها merchant_id.",
          "Events of all your merchants reach your one address, each with its merchant_id.",
        ],
        [
          "إذا خرج التاجر منك يصلك merchant.updated، ويعود طلبك باسمه unknown_merchant.",
          "When a merchant leaves you get merchant.updated, and requests made for it answer unknown_merchant.",
        ],
        [
          "ما لا يستطيعه مفتاحك لا يستطيعه باسمهم. مفتاح بلا «رؤية الأجرة» لا يرى أجورهم أيضاً.",
          "What your key cannot do for you, it cannot do for them. A key that does not see fees does not see theirs either.",
        ],
        [
          `حدّك ${PARTNER_LIMITS.requestsPerMinute} طلب في الدقيقة لكل تجارك معاً، ويزيد بالاتفاق.`,
          `Your limit is ${PARTNER_LIMITS.requestsPerMinute} requests a minute for all your merchants together, and can grow by agreement.`,
        ],
      ),
      text(
        `إذا اتفقنا أن مال تجارك يخرج لك، فأسطر كشفك من ${origin}/v1/statements/{id}/lines تشمل شحناتهم، وفي كل سطر merchant_id.`,
        `If we agreed that your merchants' money goes to you, the lines at ${origin}/v1/statements/{id}/lines include their shipments, each with its merchant_id.`,
      ),
    ],
  };
}
