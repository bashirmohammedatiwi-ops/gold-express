/** أخطاء واجهة الربط: رمز ثابت لا يتغير بعد نشره، وشرح بلغتين لمن يبرمج في الطرف الآخر */
import { MOST_STORES } from "./merchant-shop.ts";
import { MOST_PARCELS } from "./order-parcels.ts";
import { PARTNER_LIMITS } from "./partners.ts";

interface ErrorText {
  ar: string;
  en: string;
}
export const API_ERRORS = {
  required: { ar: "هذا الحقل مطلوب", en: "This field is required" },
  wrong_type: { ar: "نوع القيمة غير صحيح", en: "Wrong type for this field" },
  invalid: { ar: "القيمة غير صحيحة", en: "Invalid value" },
  too_long: { ar: "النص أطول من المسموح", en: "Text is too long" },
  too_short: { ar: "النص أقصر من المطلوب", en: "Text is too short" },
  out_of_range: { ar: "الرقم خارج المسموح", en: "Number is out of range" },
  invalid_phone: {
    ar: "رقم الموبايل غير صحيح، مثال: 07701234567",
    en: "Not an Iraqi mobile number. Example: 07701234567",
  },
  unknown_province: {
    ar: "المحافظة غير معروفة. الأسماء في /v1/areas",
    en: "Unknown province. See /v1/areas for the names",
  },
  area_not_served: {
    ar: "لا نوصل إلى هذه المنطقة الآن",
    en: "We do not deliver to this area at the moment",
  },
  origin_not_accepting: {
    ar: "الفرع الذي يستلم منك لا يستقبل هذه الشحنة الآن. المنطقة صحيحة، فتواصل معنا",
    en: "The branch that collects from you cannot take this order now. Your area is fine. Please contact us",
  },
  unknown_area: {
    ar: "المنطقة غير معروفة في هذه المحافظة. الأسماء في /v1/areas",
    en: "Unknown area in this province. See /v1/areas for the names",
  },
  invalid_amount: {
    ar: "المبلغ بالدينار كاملاً، ومن مضاعفات 250، ولا يقل عن 1,000 إلا الصفر",
    en: "Use whole dinars in multiples of 250. The least is 1,000, or 0 for a prepaid order",
  },
  declared_value_required: {
    ar: "اكتب قيمة البضاعة، لأن المبلغ صفر أو فوق 250,000",
    en: "declared_value is required when cod_amount is 0 or above 250,000",
  },
  declared_value_too_low: {
    ar: "قيمة البضاعة لا تقل عن المبلغ",
    en: "declared_value cannot be lower than cod_amount",
  },
  store_required: {
    ar: "لحسابك أكثر من متجر. أرسل store_id",
    en: "Your account has several stores. Send store_id",
  },
  unknown_store: {
    ar: "المتجر غير موجود، أو ليس من متاجر هذا المفتاح",
    en: "Unknown store, or this key does not cover it",
  },
  store_name_taken: {
    ar: "هذا اسم حسابك نفسه، وصار اسم متجرك الأول. اكتب اسماً غيره",
    en: "This is your account's own name, which your first store already has. Use another name",
  },
  store_closed: {
    ar: "هذا المتجر متوقف. يعيد صاحب الحساب فتحه من التطبيق",
    en: "This store is closed. The account owner can open it again in the app",
  },
  stores_full: {
    ar: `وصل الحساب إلى ${MOST_STORES} متجراً. تواصل معنا`,
    en: `The account has reached ${MOST_STORES} stores. Please contact us`,
  },
  ask_branch: {
    ar: "شحنات هذا الحساب كثيرة، فيفتح فرعك المتجر الجديد في وقت هادئ. تواصل معنا",
    en: "This account has many shipments, so your branch opens the new store at a quiet time. Please contact us",
  },
  period_too_long: {
    ar: "المدة لا تزيد على 93 يوماً. اطلبها على أجزاء",
    en: "A period covers up to 93 days. Ask for it in parts",
  },
  batch_size: { ar: "الدفعة من 1 إلى 100 شحنة", en: "A batch holds 1 to 100 shipments" },
  parcel_count: {
    ar: `الطلب من طردين إلى ${MOST_PARCELS} طرود. والطرد الواحد في POST /v1/shipments`,
    en: `An order has 2 to ${MOST_PARCELS} parcels. Send a single parcel to POST /v1/shipments`,
  },
  not_an_order: {
    ar: "هذه شحنة أُرسلت وحدها، لا من طلب في عدة طرود. اقرأها من /v1/shipments/{number}",
    en: "This shipment was sent alone, not in an order of several parcels. Read it at /v1/shipments/{number}",
  },
  reference_used: {
    ar: "رقم الطلب هذا لشحنة أو طلب سابق بعدد طرود آخر. اكتب رقماً غيره",
    en: "This reference belongs to an earlier shipment, or to an order with another number of parcels. Use a different one",
  },
  no_price: {
    ar: "لا نوصل إلى هذه المنطقة بعد. تواصل معنا",
    en: "We do not deliver to this area yet. Please contact us",
  },
  already_picked_up: {
    ar: "استلمنا هذه الشحنة، فلا تُعدّل ولا تُلغى من هنا",
    en: "We already hold this shipment, so it can no longer be changed or cancelled here",
  },
  still_yours: {
    ar: "لم نستلمها بعد. عدّلها أو ألغها مباشرة",
    en: "We have not collected it yet. Change or cancel it directly",
  },
  cannot_change_now: {
    ar: "لا يُقبل هذا الآن. السبب في GET /v1/shipments/{number}/answer",
    en: "This cannot be done now. GET /v1/shipments/{number}/answer tells why",
  },
  date_not_open: {
    ar: "هذا الموعد خارج الأيام الممكنة، وهي في GET /v1/shipments/{number}/answer",
    en: "This day is not open. GET /v1/shipments/{number}/answer gives the first and last one",
  },
  already_final: {
    ar: "انتهت هذه الشحنة، ولا تحتاج ملصقاً",
    en: "This shipment is finished and needs no label",
  },
  not_its_turn: {
    ar: "ليست هذه خطوتها الآن",
    en: "This step cannot come now",
  },
  not_found: { ar: "غير موجود", en: "Not found" },
  bad_key: {
    ar: "مفتاح الربط غير صحيح أو أُوقف",
    en: "The key is wrong or was stopped. Send it as: Authorization: Bearer <key>",
  },
  key_paused: {
    ar: "توقف المفتاح مؤقتاً لاستعمال غريب. يعيده صاحب الحساب من صفحة الربط",
    en: "The key is paused after unusual use. The account owner can resume it",
  },
  key_not_allowed: {
    ar: "هذا العمل ليس من صلاحيات المفتاح",
    en: "This key is not allowed to do that",
  },
  test_key_only: {
    ar: "هذا للمفتاح التجريبي وحده",
    en: "Only a test key can do this",
  },
  live_key_only: {
    ar: "هذا للمفتاح الحقيقي وحده. التجريبي للشحنات وإشعاراتها",
    en: "Only a live key can do this. A test key covers shipments and their events",
  },
  pickup_time_gone: {
    ar: "مضى هذا الموعد أو هو عطلة. المواعيد المتاحة في GET /v1/pickups",
    en: "This time has passed or is a day off. GET /v1/pickups lists the open times",
  },
  not_with_us: {
    ar: "لم نستلم هذه الشحنة، فلا شيء عندنا عنها",
    en: "We never held this shipment, so there is nothing to report about it",
  },
  unknown_shipment: {
    ar: "لا توجد شحنة بهذا الرقم",
    en: "There is no shipment with this number",
  },
  invalid_url: {
    ar: "العنوان يبدأ بـ https، وعلى الإنترنت، وبلا رقم منفذ",
    en: "Use an https address on the public internet, without a port",
  },
  webhook_in_use: {
    ar: "إشعارات هذا المفتاح تصل إلى عنوان آخر. أوقفها من تطبيق التاجر، أو أنشئ مفتاحاً لهذا النظام",
    en: "This key already sends its events to another address. Stop it in the merchant app, or create a key for this system",
  },
  no_photo: {
    ar: "لا صورة لهذا التسليم، أو لم تصل بعد من هاتف المندوب. حاول بعد دقائق",
    en: "There is no photo of this delivery, or it has not arrived from the courier's phone yet. Try again in a few minutes",
  },
  photos_needed: {
    ar: "التالفة والناقصة تحتاج صورتين جديدتين لهذه الشحنة، والبضاعة الخطأ صورة. ارفعها في /v1/photos",
    en: "Damaged and missing goods need two new photos of this shipment, wrong goods need one. Upload them to /v1/photos",
  },
  not_a_photo: {
    ar: "أرسل الصورة نفسها في جسم الطلب: JPEG أو PNG أو WebP، حتى 5 ميغابايت",
    en: "Send the photo itself as the request body: JPEG, PNG or WebP, up to 5 MB",
  },
  daily_limit: {
    ar: "وصلت حد هذا المفتاح لليوم. أكمل من التطبيق أو اتصل بنا",
    en: "This key reached its limit for today. Continue in the app or call us",
  },
  already_answered: {
    ar: "انتهى هذا الطلب: أجاب غيرك أو مضى وقته",
    en: "This request is over: someone answered it, or its time passed",
  },
  over_limit: {
    ar: "التخفيض أكبر من حد المفتاح. أرسل to_owner ليجيب صاحب الحساب",
    en: "The discount is above this key's limit. Send to_owner so the account owner can answer",
  },
  at_owner: {
    ar: "هذا الطلب عند صاحب الحساب، ويجيب عنه هو",
    en: "This request is with the account owner, who must answer it",
  },
  address_not_allowed: {
    ar: "هذا المفتاح لا يعمل من هذا السيرفر",
    en: "This key does not work from this server address",
  },
  merchant_stopped: {
    ar: "الحساب متوقف، فلا تُنشأ شحنات جديدة. تواصل معنا",
    en: "The account is stopped, so no new shipments can be created. Please contact us",
  },
  not_a_partner: {
    ar: "إدارة التجار لحساب شريك. تواصل معنا لفتحه",
    en: "Only partner accounts can manage merchants. Please contact us to open one",
  },
  unknown_merchant: {
    ar: "ليس من تجارك، أو لم يوافق صاحبه بعد. راجع /v1/merchants",
    en: "Not one of your merchants, or its owner has not agreed yet. See /v1/merchants",
  },
  merchant_linked: {
    ar: "هذا التاجر مضاف عندك برقم آخر",
    en: "You already added this merchant with another reference",
  },
  merchant_said_no: {
    ar: `رفض صاحب هذا الحساب أو خرج منك. يمكن سؤاله ثانية بعد ${PARTNER_LIMITS.askAgainDays} أيام من جوابه`,
    en: `This account's owner refused or left you. You can ask again ${PARTNER_LIMITS.askAgainDays} days after that`,
  },
  phone_not_allowed: {
    ar: "لا يمكن فتح حساب بهذا الهاتف. تواصل معنا",
    en: "An account cannot be opened with this phone. Please contact us",
  },
  forbidden: {
    ar: "الطلب مرفوض. المفتاح يُستعمل من سيرفر، لا من صفحة يراها الزبون",
    en: "Refused. Use the key from a server, never from a page customers can open",
  },
  rate_limited: {
    ar: "طلبات كثيرة. حاول بعد دقيقة",
    en: "Too many requests. Try again in a minute",
  },
  busy: { ar: "ضغط مؤقت. حاول بعد دقيقة", en: "Busy right now. Try again in a minute" },
  bad_request: { ar: "الطلب غير صحيح", en: "The request could not be read" },
  internal: {
    ar: "حدث خطأ عندنا. أعد الطلب نفسه، فلا يتكرر",
    en: "Something failed on our side. Send the same request again: it will not be duplicated",
  },
} as const satisfies Record<string, ErrorText>;
export type ApiErrorCode = keyof typeof API_ERRORS;
export const isApiErrorCode = (code: string): code is ApiErrorCode =>
  Object.hasOwn(API_ERRORS, code);

/** قُبلت الشحنة، وفيها ما يستحق أن يُراجع */
export const API_WARNINGS = {
  already_exists: {
    ar: "رقم الطلب هذا مرسل سابقاً، وهذه شحنته الأولى كما هي",
    en: "This reference was sent before. This is the first shipment, unchanged",
  },
  area_unknown: {
    ar: "لم نعرف المنطقة. يحددها موظفنا، وعندها تُحسب الأجرة",
    en: "We could not tell the area. Our staff will set it, and then the fee",
  },
  declared_value_advised: {
    ar: "المبلغ أكثر من ضعف معتادك. أرسل قيمة البضاعة قبل الاستلام",
    en: "The amount is over twice your usual. Send declared_value before pickup",
  },
  below_fee: { ar: "المبلغ أقل من أجرة التوصيل", en: "The amount is below the delivery fee" },
  possible_duplicate: {
    ar: "للزبون نفسه شحنة بالمبلغ نفسه خلال يوم",
    en: "The same customer has a shipment for the same amount within a day",
  },
  location_ignored: {
    ar: "موقع الزبون لم يُحفظ: أرسل lat وlng بالدرجات، داخل العراق",
    en: "The location was not kept: send lat and lng in degrees, inside Iraq",
  },
  unknown_fields: {
    ar: "في الطلب حقول لا نعرفها ولم نحفظها",
    en: "The request has fields we do not know and did not keep",
  },
} as const satisfies Record<string, ErrorText>;
export type ApiWarningCode = keyof typeof API_WARNINGS;
