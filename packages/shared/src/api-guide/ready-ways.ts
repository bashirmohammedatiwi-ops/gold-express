/** طريقان لا يحتاجان مبرمجاً: إضافة المتجر، ورابط يستقبل طلبات أي نظام */
import type { GuideSection, GuideWriter } from "./writer.ts";

export function readyWays({ say, text, list }: GuideWriter, origin: string): GuideSection[] {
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
            "في بوابة التاجر افتح «الربط» (وفي التطبيق: حسابي، ثم «الربط مع أنظمتك»)، ثم أنشئ مفتاحاً تجريبياً لمتجر وانسخه.",
            "In the merchant portal open «الربط» (Integration), or in the app: My account, then «الربط مع أنظمتك». Create a test key for a store and copy it.",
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
            "في بوابة التاجر افتح «الربط» (وفي التطبيق: حسابي، ثم «الربط مع أنظمتك»)، ثم افتح مفتاحاً لمتجر واحد، ثم «نظامك لا يعرف واجهتنا؟»، ثم أنشئ الرابط.",
            "In the merchant portal open «الربط» (Integration), or in the app: My account, then «الربط مع أنظمتك». Open a key for one store, then «نظامك لا يعرف واجهتنا؟» and create the link.",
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
  ];
}
