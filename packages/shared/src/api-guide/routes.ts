/** مسارات واجهة الربط بلغتين. منها دليل المبرمج، ومنها وصف كل مسار في OpenAPI */
import type { MemberPower } from "../merchant-team.ts";

export type GuideLanguage = "ar" | "en";
export type Both = Record<GuideLanguage, string>;

interface GuideRoute extends Both {
  /** null: يعمل بالتجريبي والحقيقي */
  mode: "live" | "test" | "open" | null;
  /** ما يُفتح للمفتاح من تطبيق التاجر */
  opens?: MemberPower;
}
const live = (ar: string, en: string, opens?: MemberPower): GuideRoute => ({
  ...{ ar, en, mode: "live" },
  ...(opens && { opens }),
});
const both = (ar: string, en: string): GuideRoute => ({ ar, en, mode: null });

export const API_ROUTES = {
  "POST /v1/shipments": both(
    "شحنة جديدة، أو حتى 100 معاً في shipments",
    "Create a shipment, or up to 100 at once in shipments",
  ),
  "GET /v1/shipments": both(
    "شحناتك، والأحدث أولاً. صفِّها برقم طلبك أو هاتف الزبون أو الحالة أو الأيام",
    "List your shipments, newest first. Filter by order number, customer phone, status or days",
  ),
  "GET /v1/shipments/counts": both(
    "كم شحنة في كل حالة، مما أنشأته في مدة",
    "Count the shipments created in a period, status by status",
  ),
  "GET /v1/shipments/{number}": both("الشحنة وما مرت به", "Read a shipment with its timeline"),
  "PATCH /v1/shipments/{number}": both(
    "عدّلها قبل أن نستلمها. أرسل ما تغير وحده",
    "Change it before pickup. Send only what changed",
  ),
  "POST /v1/shipments/{number}/cancel": both("ألغِها قبل أن نستلمها", "Cancel it before pickup"),
  "GET /v1/shipments/{number}/answer": both(
    "ما تستطيع أن تجيب به الآن، وأيام التأجيل الممكنة",
    "See what you can answer now and the days you can postpone to",
  ),
  "POST /v1/shipments/{number}/answer": both(
    "أجّلها، أو اطلب رجوعها، أو أخبرنا بما قاله الزبون حين اتصلت به",
    "Postpone it, ask for it back, or tell us what the customer said when you called",
  ),
  "GET /v1/shipments/{number}/photo": both(
    "صورة التسليم، بصيغة WebP",
    "Get the photo of the delivery, as WebP",
  ),
  "POST /v1/orders": both(
    "طلب واحد في عدة طرود، بأجرة توصيل واحدة",
    "Create one order in several parcels, with one delivery fee",
  ),
  "GET /v1/orders/{number}": both(
    "الطلب بكل طروده، برقم أي طرد منه",
    "Read an order with all its parcels, by the number of any of them",
  ),
  "GET /v1/shipments/{number}/label": both(
    "الملصق PDF للطباعة: ?paper=label (10×15 سم) أو square (10×10) أو a4 (أربعة في الورقة)",
    "Get the label as a PDF: ?paper=label (10×15 cm), square (10×10) or a4 (four on a sheet)",
  ),
  "GET /v1/labels": both(
    "ملصقات حتى 100 شحنة في ملف: ?numbers=A,B&paper=a4",
    "Get up to 100 labels in one PDF: ?numbers=A,B&paper=a4",
  ),
  "GET /v1/returns": both(
    "ما يعود إليك الآن وأين هو، ومنه ما ينتظرك في مخزن فرعك",
    "List what is coming back to you and where it is, such as what waits in your branch",
  ),
  "GET /v1/return-statements": both(
    "كشوف الراجع الذي سُلّم إليك، والأحدث أولاً",
    "List the statements of returns handed back to you, newest first",
  ),
  "GET /v1/return-statements/{id}": both(
    "كشف واحد بشحناته برقم طلبك",
    "Read one return statement with its shipments and your order numbers",
  ),
  "GET /v1/stores": both("متاجرك بأرقامها", "List your stores with their ids"),
  "POST /v1/stores": both("افتح متجراً جديداً في حسابك", "Open a new store in your account"),
  "POST /v1/quotes": both("أجرة التوصيل قبل الإنشاء", "Get the delivery fee before creating"),
  "GET /v1/fees": both(
    "أجرتك إلى كل منطقة معاً، لتحفظها وتعرضها عند الدفع",
    "Get your fee to every area at once, to keep and show at checkout",
  ),
  "GET /v1/areas": both("المحافظات والمناطق التي نصلها", "List the provinces and areas we serve"),
  "GET /v1/account": both(
    "لمن هذا المفتاح، وما يستطيعه",
    "See whose key this is and what it can do",
  ),
  "PUT /v1/webhook": both(
    "سجّل عنوان نظامك لتصله الإشعارات، ويعود سر التوقيع",
    "Set the address your system receives events on, and get the signing secret",
  ),
  "DELETE /v1/webhook": both("أوقف الإشعارات", "Stop sending events"),
  "GET /v1/events": both(
    "ما حدث منذ آخر قراءة، لمن لا يستقبل الإشعارات",
    "Read what happened since last time, if you do not use webhooks",
  ),
  "POST /v1/test/shipments/{number}/move": {
    ar: "حرّك شحنتك التجريبية خطوة",
    en: "Move your test shipment one step",
    mode: "test",
  },
  "GET /v1/merchants": live(
    "تجارك وحال كل منهم. لحساب شريك",
    "List your merchants and where each one stands. For partner accounts",
  ),
  "POST /v1/merchants": live(
    "أضف تاجراً من منصتك. من له حساب عندنا ينتظر موافقته",
    "Add a merchant from your platform. One who already has an account must agree first",
  ),
  "GET /v1/pickups": live(
    "شحناتك الجاهزة، والمواعيد المتاحة، والطلب المفتوح",
    "See what is ready, the open times and your open pickup",
  ),
  "POST /v1/pickups": live(
    "اطلب مندوباً. بلا time يأتي في أقرب موعد",
    "Ask for a pickup. Without time you get the nearest one",
  ),
  "POST /v1/photos": live(
    "ارفع صورة قبل فتح قضية. جسم الطلب هو الصورة نفسها",
    "Upload a photo before opening a case. The body is the photo itself",
  ),
  "POST /v1/cases": live(
    "بلّغ عن شحنة متأخرة أو تالفة أو ناقصة أو ليست بضاعتك",
    "Report a shipment that is late, damaged, incomplete or not yours",
  ),
  "GET /v1/cases": live("قضاياك، والأحدث أولاً", "List your cases, newest first"),
  "GET /v1/cases/{id}": live(
    "ردودنا وقرار التعويض",
    "Read our replies and the compensation decision",
  ),
  "GET /v1/approvals": live(
    "زبائن يطلبون مبلغاً أقل وينتظرون جوابك",
    "List customers who want another amount and wait for you",
    "amount.approve",
  ),
  "POST /v1/approvals/{id}": live(
    "وافق أو ارفض أو أرسله إلى صاحب الحساب",
    "Approve, refuse, or pass it to the account owner",
    "amount.approve",
  ),
  "GET /v1/balance": live(
    "رصيدك الآن وأين الباقي",
    "Read your balance and where the rest is",
    "money.use",
  ),
  "GET /v1/statements": live(
    "كشوفك، والأحدث أولاً",
    "List your statements, newest first",
    "money.use",
  ),
  "GET /v1/statements/{id}": live("كشف واحد", "Read one statement", "money.use"),
  "GET /v1/statements/{id}/lines": live(
    "شحنات الكشف برقم طلبك",
    "List the shipments in it with your order numbers",
    "money.use",
  ),
  "GET /v1/carrier/parcels": live(
    "ما سلّمناكم وما بعهدتكم. لشركة توصيل",
    "List what we gave you and what you hold. For delivery companies",
  ),
  "POST /v1/carrier/updates": live(
    "ما حدث لشحنة عندكم، أو حتى 100 معاً",
    "Send what happened to a shipment you hold, or up to 100 at once",
  ),
  "POST /v1/carrier/statements": live(
    "كشفكم لفترة، ويعود ما لا يتطابق مع ما عندنا وسببه",
    "Send your statement for a period and get back what does not match ours, and why",
  ),
  "GET /v1/status": {
    ar: "هل خدمتنا تعمل الآن، وما حدث في آخر شهر",
    en: "See if our service works now and what happened last month",
    mode: "open",
  },
} as const satisfies Record<string, GuideRoute>;
export type ApiRouteName = keyof typeof API_ROUTES;
export const apiRouteOf = (name: string): GuideRoute | undefined =>
  Object.hasOwn(API_ROUTES, name) ? API_ROUTES[name as ApiRouteName] : undefined;
