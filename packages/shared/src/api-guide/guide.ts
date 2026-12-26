/**
 * دليل مبرمج التاجر، من الجداول نفسها التي يعمل بها السيرفر، فلا يختلف عنه.
 * صفحته في الموقع ونسخة Markdown لمن يستعين بمساعد ذكي تُرسمان من هذه القطع.
 */
import { API_ERRORS, API_WARNINGS } from "../api-errors.ts";
import { API_EVENTS, EVENT_DAYS, OLD_SIGNING_HOURS, OUTAGE_DAYS } from "../api-events.ts";
import { TEST_STEP_NAMES, TEST_WAY } from "../api-test-life.ts";
import { KEY_REQUESTS_PER_MINUTE } from "../merchant-keys.ts";
import { FAILURE_REASONS, type FailureReason, STATUS_LABELS, type Status } from "../shipment.ts";
import {
  CREATE_EXAMPLE,
  EXAMPLE_LANGUAGE_CODES,
  EXAMPLE_LANGUAGES,
  type ExampleLanguage,
  VERIFY_EXAMPLE,
} from "./examples.ts";
import { API_ROUTES, type Both, type GuideLanguage } from "./routes.ts";

export type GuideBlock =
  | { kind: "text"; text: string }
  | { kind: "link"; label: string; url: string }
  | { kind: "list"; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; examples: { label: string; code: string }[] };
export interface GuideSection {
  id: string;
  title: string;
  blocks: GuideBlock[];
}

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

/** المفاتيح أسماء ثابتة، والقيمة شرحها */
const rowsOf = (texts: Record<string, Both>, language: GuideLanguage): string[][] =>
  Object.entries(texts).map(([code, text]) => [code, text[language]]);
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
  const say = (ar: string, en: string): string => (language === "ar" ? ar : en);
  const text = (ar: string, en: string): GuideBlock => ({ kind: "text", text: say(ar, en) });
  const list = (...items: [ar: string, en: string][]): GuideBlock => ({
    kind: "list",
    items: items.map(([ar, en]) => say(ar, en)),
  });
  const codes = (texts: Record<string, Both>): GuideBlock => ({
    kind: "table",
    head: [say("الرمز", "Code"), say("معناه", "Meaning")],
    rows: rowsOf(texts, language),
  });

  return [
    {
      id: "woocommerce",
      title: say("متجر WooCommerce، بلا برمجة", "WooCommerce shops, without code"),
      blocks: [
        text(
          "الإضافة ترسل طلبات متجرك شحنات وحدها، وتعرض أجرة كل منطقة في صفحة الدفع، وتحدّث الطلب عند تسليمه. تحتاج WordPress 6.7 وPHP 8.1 أو أحدث.",
          "The plugin sends your shop's orders as shipments, shows each area's fee at checkout, and updates the order when it is delivered. It needs WordPress 6.7 and PHP 8.1 or newer.",
        ),
        {
          kind: "link",
          label: say("نزّل الإضافة", "Download the plugin"),
          url: `${origin}/v1/woocommerce/dahab-express.zip`,
        },
        list(
          [
            "في لوحة WordPress: إضافات، ثم أضف جديداً، ثم ارفع الملف كما نزل وفعّلها.",
            "In WordPress open Plugins, then Add New, then upload the file as it is and activate it.",
          ],
          [
            "في تطبيق التاجر: حسابي، ثم «الربط مع أنظمتك»، ثم أنشئ مفتاحاً تجريبياً لمتجر وانسخه.",
            "In the merchant app open My account, then «الربط مع أنظمتك» (Integration), create a test key for a store and copy it.",
          ],
          [
            "في متجرك: WooCommerce، ثم الإعدادات، ثم التكامل، ثم «ذهب اكسبرس». الصق المفتاح واحفظ.",
            "In your shop open WooCommerce, then Settings, then Integration, then Dahab Express. Paste the key and save.",
          ],
          [
            "اطلب من متجرك طلباً واحداً كأنك زبون. تجده في صفحة الطلبات ومعه رقم يبدأ بـTEST.",
            "Order something from your own shop. The orders page shows it with a number that starts with TEST.",
          ],
          [
            "إذا أعجبك الصق المفتاح الحقيقي مكان التجريبي.",
            "When you are happy, paste the live key in place of the test key.",
          ],
        ),
      ],
    },
    {
      id: "intake",
      title: say("نظام آخر يرسل طلباته، بلا برمجة", "Other systems that send orders, without code"),
      blocks: [
        text(
          "إذا كان نظامك يرسل كل طلب جديد إلى عنوان تكتبه (وقد يسميه Webhook)، فخذ منا رابطاً وضعه فيه. يقبل JSON أو نموذجاً، بأي أسماء.",
          "If your system can send each new order to an address you give it (often called a webhook), take a link from us and put it there. It accepts JSON or a form, with any field names.",
        ),
        list(
          [
            "في تطبيق التاجر: حسابي، ثم «الربط مع أنظمتك»، ثم افتح مفتاحاً لمتجر واحد، ثم «نظامك لا يعرف واجهتنا؟»، ثم أنشئ الرابط.",
            "In the merchant app open My account, then «الربط مع أنظمتك» (Integration), open a key for one store, then «نظامك لا يعرف واجهتنا؟» and create the link.",
          ],
          ["ضعه في نظامك، وأرسل منه طلباً واحداً.", "Put it in your system and send one order."],
          [
            "يظهر الطلب في التطبيق. تأكد أين الهاتف والعنوان والمبلغ ورقم الطلب فيه، ثم احفظ.",
            "The order appears in the app. Check where its phone, address, amount and order number are, then save.",
          ],
          [
            "بعدها كل طلب جديد يصير شحنة. وما نقصه شيء يبقى في الصفحة نفسها مع سببه.",
            "From then on every new order becomes a shipment. Orders that miss something stay on that page with the reason.",
          ],
        ),
        text(
          "نظام كتبته بنفسك، أو تريد تتبع الشحنات فيه؟ أرسل ما بعد هذا إلى مبرمجك.",
          "Your own system, or you want tracking in it? The rest of this page is for your developer.",
        ),
      ],
    },
    {
      id: "start",
      title: say("البداية", "Start"),
      blocks: [
        list(
          [
            "صاحب الحساب ينشئ مفتاحاً تجريبياً من تطبيق التاجر: حسابي، ثم «الربط مع أنظمتك».",
            "The account owner creates a test key in the merchant app: My account, then «الربط مع أنظمتك» (Integration).",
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
            "الإشعار بلا هاتف ولا عنوان. إذا احتجتهما فاقرأ الشحنة برقمها.",
            "Events carry no phone or address. Read the shipment by its number if you need them.",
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
      ],
    },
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

  function keyText(mode: "live" | "test" | null, isOpened: boolean): string {
    if (mode === "test") return say("التجريبي", "Test");
    if (mode === null) return say("كلاهما", "Both");
    return isOpened
      ? say("الحقيقي، ويفتحه له صاحب الحساب", "Live, if the owner allows it")
      : say("الحقيقي", "Live");
  }
}

const cell = (text: string) => text.replaceAll("|", "\\|");
const line = (cells: string[]) => `| ${cells.map(cell).join(" | ")} |`;
function blockText(block: GuideBlock): string {
  switch (block.kind) {
    case "text":
      return block.text;
    case "link":
      return `[${block.label}](${block.url})`;
    case "list":
      return block.items.map((item) => `- ${item}`).join("\n");
    case "table":
      return [block.head, block.head.map(() => "---"), ...block.rows].map(line).join("\n");
    case "code":
      return block.examples
        .map(({ label, code }) => `**${label}**\n\n\`\`\`${label.toLowerCase()}\n${code}\`\`\``)
        .join("\n\n");
  }
}
export function apiGuideText(language: GuideLanguage, origin: string): string {
  const title = language === "ar" ? "الربط مع ذهب اكسبرس" : "Dahab Express API";
  const sections = apiGuide(language, origin).map(({ title: name, blocks }) =>
    [`## ${name}`, ...blocks.map(blockText)].join("\n\n"),
  );
  return `${[`# ${title}`, ...sections].join("\n\n")}\n`;
}
