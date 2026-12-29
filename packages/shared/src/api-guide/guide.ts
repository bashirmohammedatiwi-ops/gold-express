/**
 * دليل مبرمج التاجر، من الجداول نفسها التي يعمل بها السيرفر، فلا يختلف عنه.
 * صفحته في الموقع ونسخة Markdown لمن يستعين بمساعد ذكي تُرسمان من هذه القطع.
 */
import { API_ERRORS, API_WARNINGS } from "../api-errors.ts";
import { API_EVENTS, EVENT_DAYS, OLD_SIGNING_HOURS, OUTAGE_DAYS } from "../api-events.ts";
import { TEST_STEP_NAMES, TEST_WAY } from "../api-test-life.ts";
import { KEY_REQUESTS_PER_MINUTE } from "../merchant-keys.ts";
import { FAILURE_REASONS, type FailureReason, STATUS_LABELS, type Status } from "../shipment.ts";
import { answerSection } from "./answer-section.ts";
import { carrierSection } from "./carrier-section.ts";
import {
  CREATE_EXAMPLE,
  EXAMPLE_LANGUAGE_CODES,
  EXAMPLE_LANGUAGES,
  type ExampleLanguage,
  VERIFY_EXAMPLE,
} from "./examples.ts";
import { LOCATION_EXAMPLE } from "./order-examples.ts";
import { doorSection, ordersSection, returnsSection, storesSection } from "./order-section.ts";
import { partnerSection } from "./partner-section.ts";
import { readingSection } from "./reading-section.ts";
import { readyWays } from "./ready-ways.ts";
import { API_ROUTES, type GuideLanguage } from "./routes.ts";
import { blockText, type GuideBlock, type GuideSection, writerFor } from "./writer.ts";

const STATUSES_IN_ENGLISH: Record<Status, string> = {
  new: "Created, not picked up yet",
  picked_up: "Picked up from you",
  at_warehouse: "In one of our branches",
  in_transit: "Between branches",
  out_for_delivery: "With the courier",
  delivered: "Delivered",
  partially_delivered: "The customer kept a part of it",
  returned: "Back with you",
  lost: "Lost or damaged",
  cancelled: "Cancelled",
};
const FAILURES_IN_ENGLISH: Record<FailureReason, string> = {
  no_answer: "No answer",
  phone_off: "Phone is off",
  wrong_number: "Wrong number",
  refused: "Refused the order",
  unsuitable_product: "The product does not suit them",
  damaged_or_missing: "Damaged or incomplete",
  wrong_content: "Not what they ordered",
  price_difference: "They expected another price",
  address_problem: "Address problem",
  not_available: "Not there",
  courier_problem: "Problem with the courier",
  stopped_by_merchant: "Stopped by you",
  no_code: "The delivery code did not arrive",
};

const pairs = <K extends string>(ar: Record<K, string>, en: Record<K, string>) =>
  Object.fromEntries((Object.keys(ar) as K[]).map((key) => [key, { ar: ar[key], en: en[key] }]));
const examplesOf = (code: Record<ExampleLanguage, string>): GuideBlock => ({
  kind: "code",
  examples: EXAMPLE_LANGUAGE_CODES.map((one) => ({
    label: EXAMPLE_LANGUAGES[one],
    code: code[one],
  })),
});

export function apiGuide(language: GuideLanguage, origin: string): GuideSection[] {
  const write = writerFor(language);
  const { say, text, list, codes } = write;
  return [
    ...readyWays(write, origin),
    {
      id: "start",
      title: say("البداية", "Start"),
      blocks: [
        list(
          [
            "صاحب الحساب ينشئ مفتاحاً تجريبياً من «الربط» في بوابة التاجر، أو من التطبيق: حسابي، ثم «الربط مع أنظمتك».",
            "The account owner creates a test key in «الربط» (Integration) in the merchant portal, or in the app: My account, then «الربط مع أنظمتك».",
          ],
          [
            `كل المسارات على ${origin}، والجسم والجواب JSON.`,
            `Every path is on ${origin}. Requests and answers are JSON.`,
          ],
          [
            "أرسل المفتاح مع كل طلب: Authorization: Bearer dahab_test_…",
            "Send the key with every request: Authorization: Bearer dahab_test_…",
          ],
          [
            "المفتاح يبقى في سيرفرك. لا تضعه في صفحة أو تطبيق يصل إلى الزبون.",
            "Keep the key on your server, never in a page or an app a customer can open.",
          ],
          [
            "عندما يعمل كل شيء بدّل المفتاح بالحقيقي. لا يتغير غيره.",
            "When everything works, swap in the live key. Nothing else changes.",
          ],
        ),
      ],
    },
    {
      id: "create",
      title: say("أول شحنة", "Your first shipment"),
      blocks: [
        text(
          "خمسة حقول تكفي: reference وphone وprovince وaddress وcod_amount. المبلغ بالدينار كاملاً، وفيه أجرة التوصيل إذا كان الزبون يدفعها.",
          "Five fields are enough: reference, phone, province, address and cod_amount. The amount is in whole dinars, with the delivery fee in it if the customer pays that.",
        ),
        examplesOf(CREATE_EXAMPLE),
        list(
          [
            "reference رقم الطلب عندك. إذا انقطع الاتصال أرسل الطلب نفسه ثانية: تعود الشحنة الأولى ولا تتكرر.",
            "reference is your order number. If the connection drops, send the same request again: you get the first shipment back, not a second one.",
          ],
          [
            "شحنة ألغيتها تبقى محجوزة برقم طلبها. لإرسال الطلب من جديد اكتب reference آخر، مثل A-1001-2.",
            "A cancelled shipment keeps its order number. To send that order again use another reference, such as A-1001-2.",
          ],
          [
            "إذا لم نعرف المنطقة قُبلت الشحنة ومعها تنبيه area_unknown، ويحددها موظفنا.",
            "If we cannot tell the area, the shipment is accepted with the warning area_unknown and our staff set it.",
          ],
          [
            "declared_value مطلوبة إذا كان المبلغ صفراً أو فوق 250,000. عليها يُحسب التعويض.",
            "declared_value is required when the amount is 0 or above 250,000. Compensation is based on it.",
          ],
          [
            "إذا كان لحسابك أكثر من متجر أرسل store_id.",
            "If your account has several stores, send store_id.",
          ],
          [
            `إذا كنت تعرف موقع الزبون فأرسله: ${JSON.stringify(LOCATION_EXAMPLE).slice(1, -1)}. يراه المندوب وحده ولا يعود في الجواب، وإذا لم يصلح قُبلت الشحنة ومعها location_ignored.`,
            `If you know where the customer is, send ${JSON.stringify(LOCATION_EXAMPLE).slice(1, -1)}. Only the courier sees it and no answer repeats it. If it is not usable, the shipment is accepted with location_ignored.`,
          ],
        ),
      ],
    },
    {
      id: "test",
      title: say("التجربة", "Testing"),
      blocks: [
        text(
          `شحنات المفتاح التجريبي منفصلة عن العمل كله، وأرقامها تبدأ بـTEST. حرّكها بنفسك لترى ما يصلك: POST /v1/test/shipments/{number}/move ومعه {"step": "${TEST_WAY[0]}"}.`,
          `Test shipments are separate from all real work and their numbers start with TEST. Move them yourself to see what reaches you: POST /v1/test/shipments/{number}/move with {"step": "${TEST_WAY[0]}"}.`,
        ),
        text(
          `الخطوات: ${TEST_STEP_NAMES.join("، ")}. وطريق التسليم: ${TEST_WAY.join("، ")}.`,
          `Steps: ${TEST_STEP_NAMES.join(", ")}. The way to delivery: ${TEST_WAY.join(", ")}.`,
        ),
      ],
    },
    {
      id: "webhooks",
      title: say("الإشعارات", "Webhooks"),
      blocks: [
        text(
          "سجّل عنوان https في صفحة «الربط مع أنظمتك»، ويصلك كل تغيّر بعد ثوانٍ: {id, type, created_at, data}. أجب بـ200 خلال عشر ثوانٍ، ثم اعمل عليه.",
          "Set an https address on the Integration page and every change reaches you within seconds: {id, type, created_at, data}. Answer 200 within ten seconds, then do your work.",
        ),
        examplesOf(VERIFY_EXAMPLE),
        list(
          [
            "افحص التوقيع على الجسم كما وصل، قبل قراءة JSON. المعيار Standard Webhooks، وله مكتبات جاهزة.",
            "Check the signature on the raw body, before parsing JSON. It follows Standard Webhooks, which has ready libraries.",
          ],
          [
            "قد يصل الإشعار مرتين أو متأخراً عن غيره. id يزيد دائماً: تجاهل ما وصلك، وما هو أقدم مما عندك للشحنة نفسها.",
            "An event can arrive twice or out of order. id always grows: skip what you already have and anything older than your latest for that shipment.",
          ],
          [
            "الإشعار بلا هاتف الزبون ولا عنوانه. إذا احتجتهما فاقرأ الشحنة برقمها.",
            "Events carry no customer phone or address. Read the shipment by its number if you need them.",
          ],
          [
            `ما لم يصل نعيده عشر مرات في ثلاثة أيام. وإذا بقي سيرفرك متوقفاً ${OUTAGE_DAYS} أيام نتوقف ونخبر صاحب الحساب.`,
            `We retry what fails ten times over three days. If your server stays down for ${OUTAGE_DAYS} days we stop and tell the account owner.`,
          ],
          [
            `عند تبديل السر نوقّع بالقديم والجديد معاً ${OLD_SIGNING_HOURS} ساعة، إلا إذا قلت إن غيرك عرفه فينتهي القديم فوراً.`,
            `When the secret is replaced we sign with both for ${OLD_SIGNING_HOURS} hours, unless you say someone else learned it: then the old one ends at once.`,
          ],
          [
            `بلا إشعارات: اقرأ GET /v1/events كل دقيقة، وأرسل next السابق في after. نحفظها ${EVENT_DAYS} يوماً.`,
            `Without webhooks: read GET /v1/events every minute and send the last next as after. We keep them for ${EVENT_DAYS} days.`,
          ],
        ),
        codes(API_EVENTS),
      ],
    },
    {
      id: "paths",
      title: say("المسارات", "Paths"),
      blocks: [
        {
          kind: "table",
          head: [say("المسار", "Path"), say("ما يفعله", "What it does"), say("المفتاح", "Key")],
          rows: Object.entries(API_ROUTES).map(([path, route]) => [
            path,
            route[language],
            keyText(route.mode, "opens" in route),
          ]),
        },
        text(
          `الحقول كلها في ${origin}/v1/openapi.json، ويفتحه Postman وغيره.`,
          `Every field is in ${origin}/v1/openapi.json, which Postman and similar tools can open.`,
        ),
      ],
    },
    {
      id: "statuses",
      title: say("حالات الشحنة", "Shipment statuses"),
      blocks: [
        codes(pairs(STATUS_LABELS, STATUSES_IN_ENGLISH)),
        text(
          "is_returning تعني أنها في طريق الرجوع إليك. وإذا تعثر التسليم بقيت الحالة out_for_delivery ومعها failure_reason:",
          "is_returning means it is on its way back to you. When a delivery attempt fails, the status stays out_for_delivery with a failure_reason:",
        ),
        codes(pairs(FAILURE_REASONS, FAILURES_IN_ENGLISH)),
      ],
    },
    {
      id: "errors",
      title: say("الأخطاء والتنبيهات", "Errors and warnings"),
      blocks: [
        text(
          "الخطأ {error: {code, message, message_en, fields}}. ابنِ على code، فالنص قد يتحسن. وكل حقل خطأ باسمه في fields.",
          "An error is {error: {code, message, message_en, fields}}. Build on code, because texts may improve. Each wrong field is named in fields.",
        ),
        codes(API_ERRORS),
        text(
          "التنبيه في warnings لا يمنع القبول، لكنه يستحق أن تراجعه:",
          "A warning in warnings does not stop the shipment, but is worth a look:",
        ),
        codes(API_WARNINGS),
        text(
          `إذا عاد لك 5xx أو لم يعد جواب فالعطل عندنا: أعد الطلب بعد قليل. و${origin}/v1/status يقول ما حالنا الآن.`,
          `A 5xx or no answer means the problem is ours: try again shortly. ${origin}/v1/status tells how we are doing now.`,
        ),
      ],
    },
    ordersSection(write),
    doorSection(write),
    readingSection(write),
    answerSection(write),
    returnsSection(write),
    storesSection(write),
    partnerSection(write, origin),
    carrierSection(write),
    {
      id: "limits",
      title: say("الحدود", "Limits"),
      blocks: [
        list(
          [
            `${KEY_REQUESTS_PER_MINUTE} طلباً في الدقيقة للحساب كله. بعدها يعود 429، فانتظر ما في Retry-After. ولكثير من الشحنات استعمل الدفعة.`,
            `${KEY_REQUESTS_PER_MINUTE} requests a minute for the whole account. After that you get 429: wait for Retry-After. For many shipments send a batch.`,
          ],
          [
            "عدد غير معتاد من الشحنات يوقف المفتاح مؤقتاً، ويعيده صاحب الحساب من صفحة «الربط مع أنظمتك».",
            "An unusual number of shipments pauses the key until the account owner resumes it on the Integration page.",
          ],
          [
            "طلب المال، وتغيير من يستلمه، وقبول التعويض، والأسعار: من التطبيق وحده.",
            "Asking for a payout, changing who receives it, accepting a compensation and prices stay in the app.",
          ],
          [
            "لا نحذف حقلاً ولا نغيّر معناه في v1. قد نضيف حقولاً وأحداثاً، فتجاهل ما لا تعرفه.",
            "In v1 we never remove a field or change its meaning. We may add fields and events, so ignore what you do not know.",
          ],
        ),
      ],
    },
  ];

  function keyText(mode: "live" | "test" | "open" | null, isOpened: boolean): string {
    if (mode === "open") return say("بلا مفتاح", "No key");
    if (mode === "test") return say("التجريبي", "Test");
    if (mode === null) return say("كلاهما", "Both");
    return isOpened
      ? say("الحقيقي، ويفتحه له صاحب الحساب", "Live, if the owner allows it")
      : say("الحقيقي", "Live");
  }
}

export function apiGuideText(language: GuideLanguage, origin: string): string {
  const title = language === "ar" ? "الربط مع ذهب اكسبرس" : "Dahab Express API";
  const sections = apiGuide(language, origin).map(({ title: name, blocks }) =>
    [`## ${name}`, ...blocks.map(blockText)].join("\n\n"),
  );
  return `${[`# ${title}`, ...sections].join("\n\n")}\n`;
}
