/** قراءة الشحنات كلها: لمن يعرضها في نظامه أو يطابقها مع ما عنده */
import { API_LIST_PAGE, API_PERIOD_DAYS } from "../contracts/public-api-list.ts";
import type { GuideSection, GuideWriter } from "./writer.ts";

export const readingSection = ({ say, text, list }: GuideWriter): GuideSection => ({
  id: "list",
  title: say("كل شحناتك", "All your shipments"),
  blocks: [
    text(
      "GET /v1/shipments?phone=07701234567&status=delivered,returned&created_from=2026-12-01 يعيد {items, next}، والأحدث أولاً. كل شرط اختياري، وتجتمع الشروط.",
      "GET /v1/shipments?phone=07701234567&status=delivered,returned&created_from=2026-12-01 answers {items, next}, newest first. Every filter is optional and they combine.",
    ),
    list(
      [
        "للصفحة التالية أرسل next في cursor مع الشروط نفسها. next تكون null عند آخر صفحة.",
        "For the next page send next as cursor with the same filters. next is null on the last page.",
      ],
      [
        `limit من 1 إلى ${API_LIST_PAGE}، وإذا غاب فهو 50.`,
        `limit goes from 1 to ${API_LIST_PAGE} and is 50 when absent.`,
      ],
      [
        "phone يبحث في رقمي الزبون، ويُقبل بأي شكل: 0770 أو 964.",
        "phone looks in both customer numbers, written as 0770 or 964.",
      ],
      [
        "الأيام بتوقيت بغداد، وcreated_from وcreated_to داخلان فيها. ومفتاح لمتاجر يرى متاجره وحدها.",
        "Days follow Baghdad time and include both ends. A key for some stores sees only those stores.",
      ],
      [
        `GET /v1/shipments/counts يعيد كم شحنة في كل حالة مما أنشأته في المدة. بلا أيام: آخر شهر، والأطول ${API_PERIOD_DAYS} يوماً.`,
        `GET /v1/shipments/counts tells how many shipments created in the period are in each status. Without days: the last month. At most ${API_PERIOD_DAYS} days.`,
      ],
      [
        "لتعرف ما تغيّر لا تقرأ القائمة كل دقيقة: الإشعارات وGET /v1/events أسرع وأخف.",
        "To learn what changed, do not read the list every minute: webhooks and GET /v1/events are faster and lighter.",
      ],
    ),
  ],
});
