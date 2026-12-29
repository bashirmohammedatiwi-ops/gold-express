/** ما بعد الشحنة الواحدة: طلب في عدة طرود، ومن يصل الزبون، والراجع، والمتاجر */
import { API_RETURN_STATES } from "../contracts/public-api-returns.ts";
import { MOST_STORES } from "../merchant-shop.ts";
import { MOST_PARCELS } from "../order-parcels.ts";
import { EXAMPLE_LANGUAGE_CODES, EXAMPLE_LANGUAGES } from "./examples.ts";
import { ORDER_EXAMPLE, STORE_EXAMPLE } from "./order-examples.ts";
import type { GuideSection, GuideWriter } from "./writer.ts";

export const ordersSection = ({ say, text, list }: GuideWriter): GuideSection => ({
  id: "orders",
  title: say("طلب في عدة طرود", "An order in several parcels"),
  blocks: [
    text(
      `طلب لا يسعه طرد واحد: أرسله مرة إلى POST /v1/orders وفيه الزبون مرة واحدة، وparcels من 2 إلى ${MOST_PARCELS}. لكل طرد cod_amount وdeclared_value وpieces وdescription، وتُنشأ كلها أو لا يُنشأ شيء.`,
      `When an order does not fit in one parcel, send it once to POST /v1/orders, with the customer once and 2 to ${MOST_PARCELS} parcels. Each parcel has its own cod_amount, declared_value, pieces and description. All of them are created or none is.`,
    ),
    {
      kind: "code",
      examples: EXAMPLE_LANGUAGE_CODES.map((one) => ({
        label: EXAMPLE_LANGUAGES[one],
        code: ORDER_EXAMPLE[one],
      })),
    },
    list(
      [
        "كل طرد شحنة كاملة برقمها وملصقها («طرد 2 من 3»)، وتعمل عليها كل المسارات. وفي كل منها order: {number, parcel, parcels}. ورقم الطلب هو رقم أول طرد.",
        "Each parcel is a full shipment with its own number and label (“parcel 2 of 3”), and every path works on it. Each carries order: {number, parcel, parcels}. The order's number is its first parcel's number.",
      ],
      [
        "أجرة التوصيل مرة واحدة للطلب كله، على أول طرد يستلمه الزبون. fee في الطلب مجموعها، وfee في بقية الطرود صفر.",
        "The delivery fee is charged once for the whole order, on the first parcel the customer takes. fee on the order is the total, and the other parcels show a fee of 0.",
      ],
      [
        "إذا وصل بعضها فقط: ما استلمه الزبون يُحسب لك، والباقي يبقى شحنة مستقلة بحالها وإشعاراتها. وإذا رجع الطلب كله تُحسب أجرة رجوع واحدة.",
        "If only some arrive, what the customer took counts for you and the rest go on as shipments with their own status and events. If the whole order comes back, one return fee applies.",
      ],
      [
        "تغيير الزبون أو عنوانه بـ PATCH على أي طرد يتغير في كلها. والمبلغ والوصف لطرده وحده. والإلغاء لكل طرد برقمه.",
        "A PATCH to the customer or address on any parcel changes all of them. Amount and description belong to their parcel. Cancel each parcel by its number.",
      ],
      [
        "reference واحد للطلب كله، وإرساله ثانية يعيد الطلب نفسه. وإذا كان لشحنة سابقة يعود reference_used.",
        "One reference covers the whole order, and sending it again returns the same order. If an earlier shipment has it you get reference_used.",
      ],
    ),
  ],
});

export const doorSection = ({ say, text, list }: GuideWriter): GuideSection => ({
  id: "door",
  title: say("المندوب وصورة التسليم", "The courier and the delivery photo"),
  blocks: [
    text(
      "حين تخرج الشحنة إلى الزبون يصل courier: {name, phone} في الإشعار وفي الشحنة، وحين تُسلَّم يصل delivery_photo_url. وفي غير هذا الوقت قيمتهما null.",
      "When a shipment goes out to the customer, courier: {name, phone} comes with the event and with the shipment. When it is delivered, delivery_photo_url does. At any other time they are null.",
    ),
    list(
      [
        "phone قد يكون null إذا كان الفرع لا يعطي أرقام مندوبيه. وcourier يكون null لما تسلّمه شركة أخرى عنا.",
        "phone can be null when the branch does not share its couriers' numbers. courier is null for what another company delivers for us.",
      ],
      [
        "افتح الصورة من سيرفرك بالمفتاح نفسه: GET /v1/shipments/{number}/photo، وتعود بصيغة WebP. لا تُفتح بلا مفتاح، فاحفظ نسختك إذا أردت عرضها.",
        "Open the photo from your server with the same key: GET /v1/shipments/{number}/photo answers a WebP image. It does not open without the key, so keep your own copy if you want to show it.",
      ],
      [
        "قد يسبق الإشعار الصورة إذا كان هاتف المندوب بلا إنترنت: يعود no_photo، فأعد بعد دقائق. ولا يصوّر المندوب كل تسليم.",
        "The event can arrive before the photo when the courier's phone is offline: you get no_photo, so try again in a few minutes. Not every delivery has a photo.",
      ],
    ),
  ],
});

export const returnsSection = ({ say, text, list, codes }: GuideWriter): GuideSection => ({
  id: "returns",
  title: say("الراجع وكشوفه", "Returns and their statements"),
  blocks: [
    text(
      "GET /v1/returns يعيد ما يعود إليك الآن وأين هو، وcounts فيه عدد كل مكان. أضف ?state=ready لما ينتظرك في مخزن فرعك وحده.",
      "GET /v1/returns lists what is coming back to you and where it is, with counts for each place. Add ?state=ready for what waits in your branch's warehouse alone.",
    ),
    codes(API_RETURN_STATES),
    list(
      [
        "كل مرة نسلّمك فيها الراجع لها كشف: GET /v1/return-statements، الأحدث أولاً. وGET /v1/return-statements/{id} فيه شحناته برقم طلبك.",
        "Every time we hand returns back there is a statement: GET /v1/return-statements, newest first. GET /v1/return-statements/{id} has its shipments with your order numbers.",
      ],
      [
        "flaw في الشحنة ما كُتب عند استلامك: not_received أو damaged أو incomplete أو wrong. وnull تعني أنها وصلت سليمة.",
        "flaw is what was noted when you received it: not_received, damaged, incomplete or wrong. null means it arrived sound.",
      ],
      [
        "تأكيد العدد والاعتراض من التطبيق وحده، حتى الوقت الذي في objection_until.",
        "Confirming the count and objecting stay in the app, until the time in objection_until.",
      ],
      [
        "بالمفتاح التجريبي حرّك شحنتك بخطوة returning ثم returned، فتظهر هنا ثم في كشف يومها.",
        "With a test key move your shipment with returning and then returned. It shows here, and then in that day's statement.",
      ],
    ),
  ],
});

export const storesSection = ({ say, text, list }: GuideWriter): GuideSection => ({
  id: "stores",
  title: say("متاجرك", "Your stores"),
  blocks: [
    text(
      "GET /v1/stores يعيد متاجرك بأرقامها. ولفتح متجر من نظامك أرسل اسمه وعنوانه إلى POST /v1/stores. يعود store بـid الذي ترسله في store_id، ومعه stores كلها.",
      "GET /v1/stores lists your stores with their ids. To open one from your system, send its name and address to POST /v1/stores. It answers the store, whose id you send as store_id, and all your stores.",
    ),
    {
      kind: "code",
      examples: [{ label: "JSON", code: JSON.stringify(STORE_EXAMPLE, null, 2) }],
    },
    list(
      [
        "المتجر الجديد بأسعار حسابك وفي فرعك نفسه. متجر في محافظة أخرى يفتحه موظفنا.",
        "A new store has your account's prices and branch. Our staff open a store in another province.",
      ],
      [
        "مهم: بعد المتجر الثاني يلزم store_id في كل شحنة. وإذا كان حسابك بلا متاجر فتحنا معه متجراً باسم الحساب، وانتقل إليه ما سبق.",
        "Important: once there are two stores, every shipment needs store_id. If your account had none, we also open one with the account's name and move everything earlier into it.",
      ],
      [
        "keys_to_fix أسماء مفاتيح أخرى في حسابك يلزمها store_id من الآن. وغيرها يبقى على متجره الأول ويعمل كما كان.",
        "keys_to_fix names other keys of your account that need store_id from now on. The rest stay on the first store and work as before.",
      ],
      [
        "الاسم لا يتكرر: إرساله ثانية يعيد المتجر نفسه بـ200. والمنصة تفتح متجراً لتاجرها بالترويسة نفسها.",
        `Names are unique: sending one again returns the same store with 200. A platform opens a store for its merchant with the same header.`,
      ],
      [
        `للمفتاح الذي يعمل على الحساب كله، وحتى ${MOST_STORES} متجراً. ومتجر المفتاح التجريبي له وحده، ويُحذف بعد شهر.`,
        `For a key that covers the whole account, and up to ${MOST_STORES} stores. A store opened with a test key is seen by test keys alone and goes after a month.`,
      ],
    ),
  ],
});
