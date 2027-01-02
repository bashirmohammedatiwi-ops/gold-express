// dart format off
// ignore_for_file: type=lint
// يكتبه packages/shared/scripts/to-dart.ts من عقود السيرفر. لا يُعدّل باليد.
const inviteHours = 48;
const lateDays = 30;
const discountPerShipment = 10000;
const discountPerDay = 100000;
const cashStep = 250;
const intakeDays = 7;
const uploadDays = 7;
const uploadRows = 1000;
const leastAmount = 1000;
const leastPercent = 50;
const mostPercent = 99;
const mostReceivers = 3;
const valueNeededAbove = 250000;
const mostPhotos = 8;
const photoSide = 1600;
const resultsAtOnce = 50;
const givenAtOnce = 200;
const approvalCodeDigits = 6;
const courierReminderMinutes = 5;
const codeDigits = 4;
const recentCustomersDays = 7;
const passwordMin = 10;
const reportDays = 92;
const mostGoodsLines = 20;

const orderSentences = {
  'جاهزة للاستلام': 'جاهز للاستلام',
  'أبقيتها عندك': 'أبقيته عندك',
  'طلب آخر': 'شيء آخر',
  'استلمناها منك': 'استلمناه منك',
  'خرجت للتوصيل': 'خرج للتوصيل',
  'سُلّمت': 'سُلّم',
  'سُلّم جزء منها': 'سُلّم جزء منه',
  'رجعت إليك': 'رجع إليك',
  'راجعة إليك': 'راجع إليك',
  'مفقودة أو تالفة': 'مفقود أو تالف',
  'ملغاة': 'ملغى',
  'مؤجلة': 'مؤجل',
  'أُلغيت هذه الشحنة، فلا تُضاف إليها صورة': 'أُلغي هذا الطلب، فلا تُضاف إليه صورة',
  'استلمنا هذه الشحنة، فلا تُضاف إليها صورة': 'استلمنا هذا الطلب، فلا تُضاف إليه صورة',
  'هذه صورة شحنة أخرى. صوّر هذه وحدها': 'هذه صورة طلب آخر. صوّر هذا وحده',
  'تحركت هذه الشحنة، فتغييرها الآن طلب يؤكده من بيده الشحنة': 'تحرك هذا الطلب، فتغييره الآن يؤكده من هو بيده',
  'لا توجد شحنة بهذا الرقم': 'لا يوجد طلب بهذا الرقم',
  'لم يدخل حسابك مبلغ هذه الشحنة بعد': 'لم يدخل حسابك مبلغ هذا الطلب بعد',
  'لم نستلم هذه الشحنة، فلا شيء عندنا عنها': 'لم نستلم هذا الطلب، فلا شيء عندنا عنه',
  'إحدى الشحنات ليست في هذا الكشف': 'أحد الطلبات ليس في هذا الكشف',
  'لا شحنات جاهزة للطباعة': 'لا طلبات جاهزة للطباعة',
  'انتهت بعض هذه الشحنات، ولا تحتاج ملصقاً': 'انتهى بعض هذه الطلبات، ولا يحتاج ملصقاً',
  'أُنشئت شحنات من هذا الملف، فلا تتغير أعمدته': 'أُضيفت طلبات من هذا الملف، فلا تتغير أعمدته',
  'انتهت هذه الشحنة': 'انتهى هذا الطلب',
  'أُنشئت': 'أُضيف',
  'عُدّلت بياناتها': 'عُدّلت بياناته',
  'أُلغيت': 'أُلغي',
  'دخلت المخزن': 'دخل المخزن',
  'غادرت الفرع': 'غادر الفرع',
  'وصلت الفرع': 'وصل الفرع',
  'صُحّح تسليمها، ولم تُسلَّم بعد': 'صُحّح تسليمه، ولم يُسلَّم بعد',
  'أُلغي تسليمها، ورجعت إلى المخزن': 'أُلغي تسليمه، ورجع إلى المخزن',
  'رجعت إلى المخزن': 'رجع إلى المخزن',
  'تأكد أنها راجعة': 'تأكد أنه راجع',
  'تُرسل من جديد': 'يُرسل من جديد',
  'أُعلنت مفقودة أو تالفة': 'أُعلن مفقوداً أو تالفاً',
  'وُجدت': 'وُجد',
  'تغيرت بطلب': 'تغيّر كما طلبت',
  'تغير موعدها': 'تغيّر موعده',
  'لم أستلمها': 'لم أستلمه',
  'تالفة': 'تالف',
  'ناقصة': 'ناقص',
  'هي راجعة إليك، فلا يتغير شيء فيها': 'هو راجع إليك، فلا يتغير شيء فيه',
  'نحقق في مشكلة عليها. لا يتغير شيء حتى ننتهي': 'نحقق في مشكلة فيه. لا يتغير شيء حتى ننتهي',
  'تغيرت مرتين اليوم، فيراجع هذا التغيير موظف': 'تغيّر مرتين اليوم، فيراجع هذا التغيير موظف',
  'انتهت أيام تأجيلها. تُسلَّم أو تعود': 'انتهت أيام تأجيله. يُسلَّم أو يرجع إليك',
  'انتهت زياراتها، فيقرر الزيارة الإضافية موظف': 'انتهت زياراته، فيقرر الزيارة الإضافية موظف',
  'خرجت بالرقم القديم، فيتأكد موظف من الرقم الجديد': 'خرج بالرقم القديم، فيتأكد موظف من الرقم الجديد',
  'هي في الطريق الآن. تستطيع إيقافها بعد وصولها المخزن': 'هو في الطريق الآن. تستطيع إيقافه بعد وصوله المخزن',
  'استلمناها منك، فترجع إليك وقد تُحسب أجرة الراجع': 'استلمناه منك، فيرجع إليك وقد تُحسب أجرة الراجع',
  'ينتظر تأكيد الفرع عند وصولها': 'ينتظر تأكيد الفرع عند وصوله',
  'لم نستلمها بعد. عدّلها من صفحتها مباشرة': 'لم نستلمه بعد. عدّله من صفحته مباشرة',
  'لم نستلمها بعد. يُعدّل مبلغها من بياناتها': 'لم نستلمه بعد. يُعدّل مبلغه من بياناته',
  'هذا مبلغها الآن': 'هذا مبلغه الآن',
  'انتهت الشحنة قبله': 'انتهى الطلب قبله',
  'انتهت الشحنة قبل الرد': 'انتهى الطلب قبل الرد',
  'الشحنات غير جاهزة': 'الطلبات غير جاهزة',
  'استرجعت شحنتك': 'استرجعت طلبك',
  'ما كنت ستستلمه من هذه الشحنة': 'ما كنت ستستلمه من هذا الطلب',
  'وجدنا شحنتك، فاختر': 'وجدنا طلبك، فاختر',
  'ضاعت أو تأخرت': 'ضاع أو تأخر',
  'وصلت تالفة': 'وصل تالفاً',
  'شحنة ضاعت أو تلفت': 'طلب ضاع أو تلف',
  'شحنة تأخرت بسببنا': 'طلب تأخر بسببنا',
  'إنشاء شحنة أو تغييرها': 'إضافة طلب أو تغييره',
  'أين الشحنة ومتى تصل': 'أين الطلب ومتى يصل',
  'شحنة ضائعة أو لم تصل صاحبها': 'طلب ضائع أو لم يصل صاحبه',
  'شحنة تالفة أو ناقصة': 'طلب تالف أو ناقص',
  'يقرأ حال الشحنات، ولا ينشئ ولا يغيّر': 'يقرأ حال الطلبات، ولا يضيف ولا يغيّر',
  'أنشأ شحنة': 'أضاف طلباً',
  'عدّل شحنة': 'عدّل طلباً',
  'ألغى شحنة': 'ألغى طلباً',
  'أنشأ شحنة كتبها موظف خرج من عمله': 'أضاف طلباً كتبه موظف خرج من عمله',
  'حذف شحنة كتبها موظف خرج من عمله': 'حذف طلباً كتبه موظف خرج من عمله',
  'شحنة كتبها بلا إنترنت وصلت بعد خروجه من عمله': 'طلب كتبه بلا إنترنت وصل بعد خروجه من عمله',
  'غيّر شحنة بطلب صاحبها': 'غيّر طلباً كما طلبت',
  'وافق أن نستلم شحنة وقفت خارج العدد': 'وافق أن نستلم طلباً وقف خارج العدد',
  'أنهى كشفاً عدّه التاجر بلا تطبيق': 'أنهى كشفاً عددته بلا تطبيق',
  'سجل تذكرة دعم': 'كتب إلى المساعدة',
  'طلب دفعة لتاجر': 'طلب المال',
  'رقم الشحنة': 'رقم الطلب',
  'عدد الشحنات': 'عدد الطلبات',
  'موعدها': 'موعده',
  'أُضيفت': 'أُضيف',
  'شحنات لم تُسلَّم بعد (د.ع)': 'طلبات لم تصل بعد (د.ع)',
};
final orderPatterns = [
  (RegExp(r'^لم تُسلَّم'), 'لم يُسلَّم'),
  (RegExp(r'^سُلّمت، '), 'سُلّم، '),
  (RegExp(r'^موعدها '), 'موعده '),
  (RegExp(r'^صار مبلغها '), 'صار مبلغه '),
  (RegExp(r'^رجعت من شحنتك '), 'رجع من طلبك '),
  (RegExp(r'^أرجع الزبون بعد تسليمها '), 'أرجع الزبون بعد تسليمه '),
  (RegExp(r'هذه الشحنة'), 'هذا الطلب'),
  (RegExp(r'شحنات'), 'طلبات'),
  (RegExp(r'شحنة'), 'طلب'),
  (RegExp(r'شحنت'), 'طلب'),
];

enum GoodsAsk {
  off('off', 'لا نسأل عنها'),
  optional('optional', 'اختيارية'),
  required('required', 'لازمة'),
  range('range', 'لازمة ضمن مبلغ'),
  unknown('', '');
  const GoodsAsk(this.code, this.label);
  final String code;
  final String label;
  static GoodsAsk of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum UploadField {
  phone('phone', 'هاتف الزبون'),
  name('name', 'اسم الزبون'),
  province('province', 'المحافظة'),
  area('area', 'المنطقة'),
  address('address', 'العنوان'),
  amount('amount', 'المبلغ'),
  reference('reference', 'رقم الطلب'),
  phone2('phone2', 'هاتف ثانٍ'),
  value('value', 'قيمة البضاعة'),
  pieces('pieces', 'عدد القطع'),
  description('description', 'البضاعة'),
  notes('notes', 'ملاحظة للمندوب'),
  unknown('', '');
  const UploadField(this.code, this.label);
  final String code;
  final String label;
  static UploadField of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum KeyMode {
  test('test', 'تجريبي'),
  live('live', 'حقيقي'),
  unknown('', '');
  const KeyMode(this.code, this.label);
  final String code;
  final String label;
  static KeyMode of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum KeyPower {
  feeRead('fee.read', 'رؤية الأجرة'),
  moneyUse('money.use', 'قراءة الكشوف والرصيد'),
  amountApprove('amount.approve', 'الموافقة على تخفيض المبلغ ضمن الحد'),
  unknown('', '');
  const KeyPower(this.code, this.label);
  final String code;
  final String label;
  static KeyPower of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum KeyWork {
  store('store', 'متجر أو نظام طلبات', 'ينشئ الشحنات ويعدّلها ويطبع ملصقها، ويرى أجرتها وقضاياها. وإذا كان لكل متاجرك يفتح متجراً جديداً', [KeyPower.moneyUse, KeyPower.amountApprove]),
  accounts('accounts', 'محاسبة', 'يقرأ الكشوف والرصيد، ولا يرى الزبائن', []),
  view('view', 'متابعة فقط', 'يقرأ حال الشحنات، ولا ينشئ ولا يغيّر', [KeyPower.feeRead]),
  unknown('', '', '', []);
  const KeyWork(this.code, this.label, this.text, this.optional);
  final String code;
  final String label;
  final String text;
  final List<KeyPower> optional;
  static KeyWork of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum WebhookState {
  newValue('new', 'لم يصل شيء بعد'),
  works('works', 'يعمل'),
  down('down', 'سيرفرك لا يستقبل، ونحاول كل مدة'),
  paused('paused', 'متوقف. أصلح سيرفرك ثم أعده'),
  unknown('', '');
  const WebhookState(this.code, this.label);
  final String code;
  final String label;
  static WebhookState of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ApiEventType {
  shipmentPickedUp('shipment.picked_up', 'استلمناها من التاجر'),
  shipmentArrived('shipment.arrived', 'وصلت الفرع الذي يوصلها'),
  shipmentOutForDelivery('shipment.out_for_delivery', 'خرجت للتوصيل'),
  shipmentDelivered('shipment.delivered', 'سُلّمت'),
  shipmentPartiallyDelivered('shipment.partially_delivered', 'أخذ الزبون قسماً منها'),
  shipmentFailed('shipment.failed', 'لم تُسلَّم، ومعها السبب'),
  shipmentPostponed('shipment.postponed', 'تأجلت إلى يوم آخر'),
  shipmentDeliveryCancelled('shipment.delivery_cancelled', 'أُلغي تسجيل تسليمها، وعادت مفتوحة'),
  shipmentReturning('shipment.returning', 'راجعة إلى التاجر'),
  shipmentReturned('shipment.returned', 'رجعت إلى التاجر'),
  shipmentLost('shipment.lost', 'مفقودة أو تالفة'),
  shipmentFound('shipment.found', 'وُجدت بعد ضياعها'),
  shipmentCancelled('shipment.cancelled', 'أُلغيت'),
  shipmentUpdated('shipment.updated', 'تغيّر مبلغها أو هاتفها أو عنوانها'),
  shipmentApproved('shipment.approved', 'وافق المدير على قيمتها العالية'),
  shipmentRejected('shipment.rejected', 'لم يوافق المدير على قيمتها'),
  approvalRequested('approval.requested', 'يطلب الزبون مبلغاً آخر، وننتظر جوابك'),
  approvalEnded('approval.ended', 'انتهى طلب المبلغ، ومعه نتيجته'),
  caseUpdated('case.updated', 'رد جديد على مشكلة في شحنة، أو تغيّر حالها'),
  compensationDecided('compensation.decided', 'قرار التعويض ومبلغه'),
  statementReady('statement.ready', 'كشف جاهز للدفع'),
  statementChanged('statement.changed', 'نقص مبلغ الكشف قبل دفعه'),
  statementCancelled('statement.cancelled', 'أُلغي كشف كان جاهزاً، وقد يأتي بعده بديله'),
  statementPaid('statement.paid', 'دُفع الكشف'),
  merchantUpdated('merchant.updated', 'وافق تاجر على الانضمام إليك أو رفض أو خرج. للشركاء'),
  ping('ping', 'تجربة الوصول'),
  unknown('', '');
  const ApiEventType(this.code, this.label);
  final String code;
  final String label;
  static ApiEventType of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum DeliveryStatus {
  waiting('waiting'),
  sent('sent'),
  failed('failed'),
  unknown('');
  const DeliveryStatus(this.code);
  final String code;
  static DeliveryStatus of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum MemberPower {
  feeRead('fee.read', 'رؤية الأجرة'),
  amountApprove('amount.approve', 'الموافقة على المبلغ والتسليم الجزئي'),
  claimsOpen('claims.open', 'فتح المطالبات'),
  exportsDownload('exports.download', 'تنزيل الملفات'),
  moneyUse('money.use', 'المال: يرى مال كل المتاجر ويطلبه'),
  teamManage('team.manage', 'إدارة الفريق'),
  shipmentsRead('shipments.read', ''),
  shipmentsCreate('shipments.create', ''),
  shipmentsHandover('shipments.handover', ''),
  changesRequest('changes.request', ''),
  ticketsOpen('tickets.open', ''),
  accountOwn('account.own', ''),
  unknown('', '');
  const MemberPower(this.code, this.label);
  final String code;
  final String label;
  static MemberPower of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum MemberJob {
  owner('owner', 'صاحب الحساب', 'كل شيء في الحساب', '', [MemberPower.shipmentsRead, MemberPower.shipmentsCreate, MemberPower.shipmentsHandover, MemberPower.changesRequest, MemberPower.ticketsOpen, MemberPower.accountOwn], [MemberPower.feeRead, MemberPower.amountApprove, MemberPower.claimsOpen, MemberPower.exportsDownload, MemberPower.moneyUse, MemberPower.teamManage], [MemberPower.feeRead, MemberPower.amountApprove, MemberPower.claimsOpen, MemberPower.exportsDownload, MemberPower.moneyUse, MemberPower.teamManage, MemberPower.shipmentsHandover, MemberPower.changesRequest, MemberPower.ticketsOpen, MemberPower.accountOwn]),
  storeManager('store_manager', 'مدير متجر', 'كل عمل الشحنات في متاجره، ورؤية الأجرة، والموافقة على تخفيض المبلغ ضمن حده، وفتح المطالبات، وإدارة موظفي متاجره', 'رؤية رصيد كل المتاجر وكشوفها، وطلب المال، وجواب التعويض', [MemberPower.shipmentsRead, MemberPower.shipmentsCreate, MemberPower.shipmentsHandover, MemberPower.changesRequest, MemberPower.ticketsOpen], [MemberPower.feeRead, MemberPower.amountApprove, MemberPower.claimsOpen, MemberPower.teamManage], [MemberPower.moneyUse, MemberPower.teamManage]),
  orderEntry('order_entry', 'إدخال الطلبات', 'إنشاء الشحنات، وتعديلها وإلغاؤها قبل الاستلام، والتتبع', 'الموافقة على تخفيض المبلغ ضمن حده، ورؤية الأجرة، ورؤية رصيد كل المتاجر وكشوفها، وطلب المال، وجواب التعويض', [MemberPower.shipmentsRead, MemberPower.shipmentsCreate], [], [MemberPower.moneyUse, MemberPower.teamManage]),
  packing('packing', 'تجهيز وتسليم', 'طباعة الملصقات، وطلب الاستلام، وتأكيد العدد مع المندوب، واستلام الرواجع', 'إنشاء شحنة أو تغييرها، ورؤية رصيد كل المتاجر وكشوفها، وطلب المال، وجواب التعويض', [MemberPower.shipmentsRead, MemberPower.shipmentsHandover], [], [MemberPower.moneyUse, MemberPower.teamManage]),
  customerService('customer_service', 'خدمة الزبائن', 'التتبع، وطلب تغيير الموعد أو العنوان، والتذاكر', 'الموافقة على تخفيض المبلغ ضمن حده، ورؤية الأجرة، ورؤية رصيد كل المتاجر وكشوفها، وطلب المال، وجواب التعويض', [MemberPower.shipmentsRead, MemberPower.changesRequest, MemberPower.ticketsOpen], [], [MemberPower.moneyUse, MemberPower.teamManage]),
  accountant('accountant', 'محاسب', 'الاعتراض على سطر في الكشف، ورؤية رصيد كل المتاجر وكشوفها، وطلب المال، وجواب التعويض، ورؤية الأجرة، وتنزيل الملفات', 'إنشاء شحنة، وتغيير جهة الدفع، والموافقة على تخفيض المبلغ ضمن حده', [], [MemberPower.moneyUse, MemberPower.feeRead, MemberPower.exportsDownload], [MemberPower.moneyUse, MemberPower.teamManage]),
  viewer('viewer', 'مطّلع', 'رؤية شحنات متاجره', 'أي تغيير، ورؤية رصيد كل المتاجر وكشوفها، وطلب المال، وجواب التعويض', [MemberPower.shipmentsRead], [], [MemberPower.moneyUse, MemberPower.teamManage]),
  unknown('', '', '', '', [], [], []);
  const MemberJob(this.code, this.label, this.can, this.cannot, this.fixed, this.optional, this.held);
  final String code;
  final String label;
  final String can;
  final String cannot;
  final List<MemberPower> fixed;
  final List<MemberPower> optional;
  final List<MemberPower> held;
  static MemberJob of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum Governorate {
  baghdad('baghdad', 'بغداد'),
  basra('basra', 'البصرة'),
  nineveh('nineveh', 'نينوى'),
  erbil('erbil', 'أربيل'),
  sulaymaniyah('sulaymaniyah', 'السليمانية'),
  duhok('duhok', 'دهوك'),
  halabja('halabja', 'حلبجة'),
  kirkuk('kirkuk', 'كركوك'),
  najaf('najaf', 'النجف'),
  karbala('karbala', 'كربلاء'),
  babil('babil', 'بابل'),
  anbar('anbar', 'الأنبار'),
  diyala('diyala', 'ديالى'),
  salahaddin('salahaddin', 'صلاح الدين'),
  wasit('wasit', 'واسط'),
  maysan('maysan', 'ميسان'),
  dhiqar('dhiqar', 'ذي قار'),
  muthanna('muthanna', 'المثنى'),
  qadisiyah('qadisiyah', 'القادسية'),
  unknown('', '');
  const Governorate(this.code, this.label);
  final String code;
  final String label;
  static Governorate of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ParcelSize {
  small('small', 'صغير'),
  medium('medium', 'وسط'),
  large('large', 'كبير'),
  unknown('', '');
  const ParcelSize(this.code, this.label);
  final String code;
  final String label;
  static ParcelSize of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnView {
  needs('needs', 'تحتاجك'),
  running('running', 'جارية'),
  returning('returning', 'راجعة'),
  delivered('delivered', 'سُلّمت'),
  ended('ended', 'انتهت بلا تسليم'),
  unknown('', '');
  const OwnView(this.code, this.label);
  final String code;
  final String label;
  static OwnView of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ChangeKind {
  date('date', 'موعد التوصيل'),
  address('address', 'العنوان'),
  phone('phone', 'رقم الزبون'),
  phone2('phone2', 'رقم ثانٍ للزبون'),
  note('note', 'ملاحظة للمندوب'),
  cancel('cancel', 'إلغاء الشحنة'),
  amount('amount', 'المبلغ'),
  unknown('', '');
  const ChangeKind(this.code, this.label);
  final String code;
  final String label;
  static ChangeKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum PickupMiss {
  closed('closed', 'المكان مغلق'),
  nobody('nobody', 'لم يجد من يسلّمه'),
  notReady('not_ready', 'الشحنات غير جاهزة'),
  unknown('', '');
  const PickupMiss(this.code, this.label);
  final String code;
  final String label;
  static PickupMiss of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum HandoverKind {
  pickup('pickup'),
  returnValue('return'),
  unknown('');
  const HandoverKind(this.code);
  final String code;
  static HandoverKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ReturnFlaw {
  notReceived('not_received', 'لم أستلمها'),
  damaged('damaged', 'تالفة'),
  incomplete('incomplete', 'ناقصة'),
  wrong('wrong', 'ليست بضاعتي'),
  unknown('', '');
  const ReturnFlaw(this.code, this.label);
  final String code;
  final String label;
  static ReturnFlaw of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum PickupCheckKind {
  packing('packing'),
  value('value'),
  unknown('');
  const PickupCheckKind(this.code);
  final String code;
  static PickupCheckKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum PickupCheckAnswer {
  agreed('agreed'),
  repacks('repacks'),
  repacked('repacked'),
  refused('refused'),
  left('left'),
  lowered('lowered'),
  unknown('');
  const PickupCheckAnswer(this.code);
  final String code;
  static PickupCheckAnswer of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum HandoverStatus {
  counting('counting'),
  confirming('confirming'),
  done('done'),
  cancelled('cancelled'),
  unknown('');
  const HandoverStatus(this.code);
  final String code;
  static HandoverStatus of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum PickupPart {
  morning('morning'),
  afternoon('afternoon'),
  unknown('');
  const PickupPart(this.code);
  final String code;
  static PickupPart of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ChangeWay {
  now('now'),
  ownerCode('owner_code'),
  staff('staff'),
  no('no'),
  unknown('');
  const ChangeWay(this.code);
  final String code;
  static ChangeWay of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnStage {
  yours('yours', 'عندك'),
  taken('taken', 'استلمناها'),
  stored('stored', 'المخزن'),
  courier('courier', 'المندوب'),
  done('done', 'التسليم'),
  unknown('', '');
  const OwnStage(this.code, this.label);
  final String code;
  final String label;
  static OwnStage of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnTone {
  plain('plain'),
  moving('moving'),
  waiting('waiting'),
  good('good'),
  returning('returning'),
  bad('bad'),
  unknown('');
  const OwnTone(this.code);
  final String code;
  static OwnTone of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum AssistantChangeState {
  proposed('proposed'),
  sent('sent'),
  dropped('dropped'),
  unknown('');
  const AssistantChangeState(this.code);
  final String code;
  static AssistantChangeState of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum AssistantScreen {
  amount('amount', 'تغيير المبلغ'),
  edit('edit', 'تعديل الشحنة'),
  problem('problem', 'عندي مشكلة'),
  money('money', 'مالي'),
  unknown('', '');
  const AssistantScreen(this.code, this.label);
  final String code;
  final String label;
  static AssistantScreen of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum PayoutStatus {
  requested('requested', 'أُرسل'),
  reviewed('reviewed', 'قيد الموافقة'),
  approved('approved', 'وافقنا'),
  out('out', 'في الطريق إليك'),
  paid('paid', 'مدفوع'),
  rejected('rejected', 'مرفوض'),
  cancelled('cancelled', 'ملغى'),
  unknown('', '');
  const PayoutStatus(this.code, this.label);
  final String code;
  final String label;
  static PayoutStatus of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum PayoutMethod {
  atBranch('at_branch', 'تستلمه من الفرع'),
  sent('sent', 'نرسله إليك'),
  unknown('', '');
  const PayoutMethod(this.code, this.label);
  final String code;
  final String label;
  static PayoutMethod of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum DueKind {
  delivery('delivery', 'تسليم'),
  deliveryUndone('delivery_undone', 'تصحيح تسليم مدفوع'),
  deliveryCancelled('delivery_cancelled', 'إلغاء تسليم مدفوع'),
  returnFee('return_fee', 'أجرة راجع'),
  returnPaid('return_paid', 'راجع دفع زبونه أجرته'),
  compensation('compensation', 'تعويض'),
  feeRefund('fee_refund', 'إعادة أجرة'),
  compensationReturned('compensation_returned', 'تعويض أعدته إلينا'),
  differenceReturned('difference_returned', 'فرق أعدته إلينا'),
  advanceRepaid('advance_repaid', 'تسديد السلفة'),
  opening('opening', 'من النظام القديم'),
  carrierSettled('carrier_settled', 'تسوية بالصافي مع الشركة'),
  partnerCommission('partner_commission', 'عمولتك عن شحنة تاجرك'),
  unknown('', '');
  const DueKind(this.code, this.label);
  final String code;
  final String label;
  static DueKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum DuePlace {
  waiting('waiting'),
  held('held'),
  available('available'),
  reserved('reserved'),
  paid('paid'),
  unknown('');
  const DuePlace(this.code);
  final String code;
  static DuePlace of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OpeningAnswer {
  agreed('agreed'),
  objected('objected'),
  unknown('');
  const OpeningAnswer(this.code);
  final String code;
  static OpeningAnswer of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum LookupOutcome {
  own('own'),
  shared('shared'),
  none('none'),
  paused('paused'),
  limited('limited'),
  unknown('');
  const LookupOutcome(this.code);
  final String code;
  static LookupOutcome of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ScoreLevel {
  excellent('excellent', 'ممتاز'),
  good('good', 'جيد'),
  fair('fair', 'متوسط'),
  callFirst('call_first', 'يُنصح بالاتصال قبل الإرسال'),
  newValue('new', 'زبون جديد'),
  oneSided('one_sided', 'السجل غير كافٍ للدرجة'),
  none('none', 'لا طلبات سابقة'),
  unknown('', '');
  const ScoreLevel(this.code, this.label);
  final String code;
  final String label;
  static ScoreLevel of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnNeed {
  phone('phone'),
  address('address'),
  answer('answer'),
  amount('amount'),
  belowFee('below_fee'),
  unknown('');
  const OwnNeed(this.code);
  final String code;
  static OwnNeed of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnPlace {
  yours('yours', 'عندك'),
  company('company', 'عند الشركة'),
  courier('courier', 'مع المندوب'),
  arrived('arrived', 'وصل'),
  back('back', 'راجع إليك'),
  ended('ended', 'انتهى بلا توصيل'),
  unknown('', '');
  const OwnPlace(this.code, this.label);
  final String code;
  final String label;
  static OwnPlace of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnStep {
  fixPhone('fix_phone'),
  fixAddress('fix_address'),
  answer('answer'),
  answerAmount('answer_amount'),
  raiseAmount('raise_amount'),
  confirmCount('confirm_count'),
  release('release'),
  print('print'),
  askCourier('ask_courier'),
  confirmReturn('confirm_return'),
  collect('collect'),
  unknown('');
  const OwnStep(this.code);
  final String code;
  static OwnStep of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnMark {
  going('going'),
  heldBack('held_back'),
  unprinted('unprinted'),
  today('today'),
  returned('returned'),
  created('created'),
  unknown('');
  const OwnMark(this.code);
  final String code;
  static OwnMark of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnOrderSort {
  reference('reference'),
  area('area'),
  governorate('governorate'),
  codAmount('codAmount'),
  createdAt('createdAt'),
  unknown('');
  const OwnOrderSort(this.code);
  final String code;
  static OwnOrderSort of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum LabelPaper {
  label('label'),
  square('square'),
  a4('a4'),
  unknown('');
  const LabelPaper(this.code);
  final String code;
  static LabelPaper of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnProblem {
  late('late', 'ضاعت أو تأخرت', [MemberPower.ticketsOpen, MemberPower.claimsOpen], 0, ''),
  damaged('damaged', 'وصلت تالفة', [MemberPower.claimsOpen], 2, 'صورة العلبة، وصورة القطعة'),
  missingPiece('missing_piece', 'قطعة ناقصة', [MemberPower.claimsOpen], 2, 'صورة العلبة، وصورة القطعة'),
  wrongGoods('wrong_goods', 'ليست بضاعتي', [MemberPower.claimsOpen], 1, 'صورة ما وصلك'),
  wrongLine('wrong_line', 'مبلغ الشحنة غير صحيح', [MemberPower.moneyUse], 0, ''),
  payout('payout', 'سؤال عن كشف', [MemberPower.moneyUse], 0, ''),
  person('person', 'شكوى على شخص', [MemberPower.ticketsOpen], 0, ''),
  other('other', 'طلب آخر', [MemberPower.changesRequest, MemberPower.ticketsOpen, MemberPower.moneyUse], 0, ''),
  unknown('', '', [], 0, '');
  const OwnProblem(this.code, this.label, this.powers, this.photosNeeded, this.photosLabel);
  final String code;
  final String label;
  final List<MemberPower> powers;
  final int photosNeeded;
  final String photosLabel;
  static OwnProblem of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum TicketStatus {
  open('open', 'ننظر فيه'),
  waiting('waiting', 'ننتظر ردك'),
  inCase('in_case', 'فتحنا له قضية'),
  solved('solved', 'أجبنا عنه'),
  closed('closed', 'انتهى'),
  unknown('', '');
  const TicketStatus(this.code, this.label);
  final String code;
  final String label;
  static TicketStatus of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnTicketLineKind {
  opened('opened', 'الطلب'),
  reply('reply', 'ردنا'),
  ask('ask', 'سؤالنا'),
  solve('solve', 'جوابنا'),
  assistant('assistant', 'جواب المساعد'),
  toCase('to_case', 'فتحنا قضية لنعرف ما حدث'),
  toFollowUp('to_follow_up', 'وصل الطلب إلى المتابعة'),
  caseClosed('case_closed', 'انتهت القضية، ونكتب لك النتيجة'),
  answer('answer', 'رد التاجر'),
  confirm('confirm', 'انتهى الطلب'),
  reopen('reopen', 'فُتح من جديد'),
  silent('silent', 'أُغلق لأننا لم نستلم رداً'),
  unknown('', '');
  const OwnTicketLineKind(this.code, this.label);
  final String code;
  final String label;
  static OwnTicketLineKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnTicketStep {
  answer('answer'),
  confirm('confirm'),
  reopen('reopen'),
  unknown('');
  const OwnTicketStep(this.code);
  final String code;
  static OwnTicketStep of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum TicketRating {
  good('good', 'جيد'),
  bad('bad', 'سيئ'),
  unknown('', '');
  const TicketRating(this.code, this.label);
  final String code;
  final String label;
  static TicketRating of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnCompensationState {
  counting('counting', 'نحسب تعويضك'),
  answer('answer', 'ننتظر ردك'),
  objected('objected', 'ننظر في اعتراضك'),
  paid('paid', 'دخل حسابك'),
  refused('refused', 'لم نوافق'),
  found('found', 'وجدنا شحنتك، فاختر'),
  returned('returned', 'استرجعت شحنتك'),
  unknown('', '');
  const OwnCompensationState(this.code, this.label);
  final String code;
  final String label;
  static OwnCompensationState of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum OwnCompensationAnswer {
  accept('accept'),
  object('object'),
  takeBack('take_back'),
  keep('keep'),
  unknown('');
  const OwnCompensationAnswer(this.code);
  final String code;
  static OwnCompensationAnswer of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum CompensationReason {
  lost('lost', 'شحنة ضاعت أو تلفت'),
  lostReturn('lost_return', 'راجع ضاع أو تلف'),
  partial('partial', 'تلف أو نقص في شحنة'),
  delay('delay', 'شحنة تأخرت بسببنا'),
  fee('fee', 'أجرة أُخذت خطأ'),
  unknown('', '');
  const CompensationReason(this.code, this.label);
  final String code;
  final String label;
  static CompensationReason of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum CompensationBasis {
  collected('collected', 'ما كنت ستستلمه من هذه الشحنة'),
  declared('declared', 'القيمة التي أعلنتها'),
  invoice('invoice', 'فاتورة الشراء'),
  market('market', 'سعر السوق، متوسط ثلاثة أسعار'),
  agreed('agreed', 'المبلغ الذي اتفقنا عليه'),
  fee('fee', 'الأجرة وحدها'),
  unknown('', '');
  const CompensationBasis(this.code, this.label);
  final String code;
  final String label;
  static CompensationBasis of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum SignInStage {
  device('device'),
  deviceRefused('device_refused'),
  mfa('mfa'),
  changePassword('change_password'),
  setupMfa('setup_mfa'),
  ready('ready'),
  unknown('');
  const SignInStage(this.code);
  final String code;
  static SignInStage of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum Permission {
  dashboardUse('dashboard.use'),
  branchesRead('branches.read'),
  branchesWrite('branches.write'),
  stationsWrite('stations.write'),
  usersRead('users.read'),
  usersWrite('users.write'),
  auditRead('audit.read'),
  merchantsRead('merchants.read'),
  merchantsWrite('merchants.write'),
  partnersWrite('partners.write'),
  pricesRead('prices.read'),
  pricesWrite('prices.write'),
  agreementsPropose('agreements.propose'),
  agreementsApprove('agreements.approve'),
  shipmentsRead('shipments.read'),
  shipmentsWrite('shipments.write'),
  shipmentsCancel('shipments.cancel'),
  shipmentsCarry('shipments.carry'),
  shipmentsStore('shipments.store'),
  pickupsApprove('pickups.approve'),
  shipmentsFollowUp('shipments.follow_up'),
  shipmentsResolve('shipments.resolve'),
  shipmentsForceDeliver('shipments.force_deliver'),
  couriersWitness('couriers.witness'),
  couriersSupervise('couriers.supervise'),
  workRulesWrite('work_rules.write'),
  moneyRead('money.read'),
  cashReceive('cash.receive'),
  cashApprove('cash.approve'),
  payoutsPrepare('payouts.prepare'),
  payoutsApprove('payouts.approve'),
  payoutsApproveLarge('payouts.approve_large'),
  earlyPayRequest('early_pay.request'),
  earlyPayDecide('early_pay.decide'),
  advancesRequest('advances.request'),
  advancesDecide('advances.decide'),
  differencesDecide('differences.decide'),
  ticketsWork('tickets.work'),
  messagesManage('messages.manage'),
  merchantTeamsStop('merchant_teams.stop'),
  casesWork('cases.work'),
  casesDecide('cases.decide'),
  compensationsPropose('compensations.propose'),
  compensationsApprove('compensations.approve'),
  exportsApprove('exports.approve'),
  exportsPhones('exports.phones'),
  openingsPrepare('openings.prepare'),
  openingsSign('openings.sign'),
  openingsCheck('openings.check'),
  openingsApprove('openings.approve'),
  systemManage('system.manage'),
  unknown('');
  const Permission(this.code);
  final String code;
  static Permission of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum DayState {
  notStarted('not_started', 'لم يوافق على قائمته'),
  working('working', 'يعمل الآن'),
  closed('closed', 'انتهى يومه'),
  unknown('', '');
  const DayState(this.code, this.label);
  final String code;
  final String label;
  static DayState of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum StopState {
  offered('offered'),
  toVisit('to_visit'),
  visited('visited'),
  later('later'),
  returning('returning'),
  unknown('');
  const StopState(this.code);
  final String code;
  static StopState of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ClosingNeed {
  result('result', 'بلا نتيجة اليوم'),
  returnValue('return', 'تعود إلى المخزن'),
  scan('scan', 'تُمسح أمام الشاهد'),
  unknown('', '');
  const ClosingNeed(this.code, this.label);
  final String code;
  final String label;
  static ClosingNeed of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum CourierReportKind {
  danger('danger', 'حادث أو خطر عليّ'),
  lost('lost', 'فقدت شحنة'),
  cash('cash', 'فقدت نقداً'),
  vehicle('vehicle', 'المركبة تعطلت'),
  unknown('', '');
  const CourierReportKind(this.code, this.label);
  final String code;
  final String label;
  static CourierReportKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ClosingAnswer {
  agreed('agreed'),
  recount('recount'),
  unknown('');
  const ClosingAnswer(this.code);
  final String code;
  static ClosingAnswer of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ManifestEnding {
  delivered('delivered', 'سُلّمت'),
  returned('returned', 'رجعت إلى المخزن'),
  moved('moved', 'نُقلت إلى مندوب آخر'),
  lost('lost', 'فُقدت أو تلفت'),
  unknown('', '');
  const ManifestEnding(this.code, this.label);
  final String code;
  final String label;
  static ManifestEnding of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum CourierResult {
  deliver('deliver'),
  failAttempt('fail_attempt'),
  postpone('postpone'),
  notReached('not_reached'),
  unknown('');
  const CourierResult(this.code);
  final String code;
  static CourierResult of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ResultOutcome {
  saved('saved'),
  again('again'),
  supervisor('supervisor'),
  unknown('');
  const ResultOutcome(this.code);
  final String code;
  static ResultOutcome of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ProofNeed {
  none('none'),
  codeOrPhoto('code_or_photo'),
  codeValue('code'),
  unknown('');
  const ProofNeed(this.code);
  final String code;
  static ProofNeed of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum CodeWay {
  customer('customer', 'رمز الزبون'),
  substitute('substitute', 'رمز بديل من المتابعة'),
  owner('owner', 'رمز صاحب حساب التاجر'),
  unknown('', '');
  const CodeWay(this.code, this.label);
  final String code;
  final String label;
  static CodeWay of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum FlawShot {
  box('box', 'العلبة'),
  content('content', 'المحتوى'),
  sticker('sticker', 'الملصق'),
  unknown('', '');
  const FlawShot(this.code, this.label);
  final String code;
  final String label;
  static FlawShot of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum FailureReason {
  noAnswer('no_answer', 'لا يرد', [], false),
  phoneOff('phone_off', 'الهاتف لا يعمل', [], false),
  wrongNumber('wrong_number', 'رقم خطأ', [], false),
  refused('refused', 'رفض الطلب', [], true),
  unsuitableProduct('unsuitable_product', 'المنتج غير مناسب', [], true),
  damagedOrMissing('damaged_or_missing', 'تالفة أو ناقصة', [FlawShot.box, FlawShot.content, FlawShot.sticker], false),
  wrongContent('wrong_content', 'المحتوى غير المطلوب', [FlawShot.content, FlawShot.sticker], true),
  priceDifference('price_difference', 'اختلاف السعر', [], true),
  addressProblem('address_problem', 'مشكلة عنوان', [], false),
  notAvailable('not_available', 'غير متواجد', [], false),
  courierProblem('courier_problem', 'مشكلة مع المندوب', [], false),
  stoppedByMerchant('stopped_by_merchant', 'أوقفها التاجر', [], false),
  noCode('no_code', 'لم يصل رمز التسليم', [], false),
  unknown('', '', [], false);
  const FailureReason(this.code, this.label, this.shots, this.mayPayFee);
  final String code;
  final String label;
  final List<FlawShot> shots;
  final bool mayPayFee;
  static FailureReason of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ReasonKind {
  failure('failure', 'لم تُسلَّم'),
  postpone('postpone', 'أُجّلت'),
  unknown('', '');
  const ReasonKind(this.code, this.label);
  final String code;
  final String label;
  static ReasonKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum ReturnReason {
  returnDecided('return_decided', 'تأكد راجعها'),
  needsCase('needs_case', 'تالفة أو محتواها خطأ، ولها قضية'),
  noCode('no_code', 'لم يصل رمزها، وقيمتها لا تبيت مع المندوب'),
  visitsUsed('visits_used', 'انتهت زياراتها، وتنتظر تأكيد الراجع'),
  highValue('high_value', 'قيمتها فوق ما يبيت مع المندوب'),
  timeOver('time_over', 'انتهت مدة بقائها معه'),
  postponedTooFar('postponed_too_far', 'موعدها بعد مدة بقائها معه'),
  courierLeaves('courier_leaves', 'المندوب لا يعمل في اليوم القادم'),
  longHoliday('long_holiday', 'أمامها عطلة أطول من يوم'),
  unknown('', '');
  const ReturnReason(this.code, this.label);
  final String code;
  final String label;
  static ReturnReason of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum CourierTrouble {
  atCustomer('at_customer', 'أنا عند الزبون الآن'),
  offRoute('off_route', 'خارج طريقي اليوم'),
  incomplete('incomplete', 'العنوان ناقص'),
  notWithMe('not_with_me', 'الشحنة ليست معي'),
  unknown('', '');
  const CourierTrouble(this.code, this.label);
  final String code;
  final String label;
  static CourierTrouble of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum AmountKind {
  amount('amount', 'دفع مبلغاً آخر'),
  partial('partial', 'أخذ قسماً منها'),
  swap('swap', 'تبديل'),
  unknown('', '');
  const AmountKind(this.code, this.label);
  final String code;
  final String label;
  static AmountKind of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum CodeSource {
  message('message'),
  app('app'),
  password('password'),
  unknown('');
  const CodeSource(this.code);
  final String code;
  static CodeSource of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum AmountStatus {
  waiting('waiting'),
  approved('approved'),
  refused('refused'),
  expired('expired'),
  replaced('replaced'),
  dropped('dropped'),
  unknown('');
  const AmountStatus(this.code);
  final String code;
  static AmountStatus of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum AmountReason {
  agreedLess('agreed_less', 'السعر المتفق أقل'),
  cannotPay('cannot_pay', 'لا يملك المبلغ'),
  refusesFee('refuses_fee', 'رفض الأجرة'),
  unknown('', '');
  const AmountReason(this.code, this.label);
  final String code;
  final String label;
  static AmountReason of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

class ErrorBody {
  const ErrorBody({required this.code, required this.message, required this.fields, required this.choices});
  factory ErrorBody.fromJson(Map<String, dynamic> json) => ErrorBody(
    code: json['code'] as String,
    message: json['message'] as String,
    fields: json['fields'] == null ? null : {for (final MapEntry(:key, :value) in (json['fields'] as Map<String, dynamic>).entries) key: value as String},
    choices: json['choices'] == null ? null : [for (final one in json['choices'] as List<dynamic>) ParcelChoice.fromJson(one as Map<String, dynamic>)],
  );
  final String code;
  final String message;
  final Map<String, String>? fields;
  final List<ParcelChoice>? choices;
}

class MemberLoginSetup {
  const MemberLoginSetup({required this.secret, required this.uri});
  factory MemberLoginSetup.fromJson(Map<String, dynamic> json) => MemberLoginSetup(
    secret: json['secret'] as String,
    uri: json['uri'] as String,
  );
  final String secret;
  final String uri;
}

class MemberLogin {
  const MemberLogin({required this.needsCode, required this.codeFrom, required this.needsPassword, required this.linksApp, required this.setup, required this.needsApproval});
  factory MemberLogin.fromJson(Map<String, dynamic> json) => MemberLogin(
    needsCode: json['needsCode'] as bool,
    codeFrom: CodeSource.of(json['codeFrom'] as String),
    needsPassword: json['needsPassword'] as bool,
    linksApp: json['linksApp'] as bool,
    setup: json['setup'] == null ? null : MemberLoginSetup.fromJson(json['setup'] as Map<String, dynamic>),
    needsApproval: json['needsApproval'] as bool,
  );
  final bool needsCode;
  final CodeSource codeFrom;
  final bool needsPassword;
  final bool linksApp;
  final MemberLoginSetup? setup;
  final bool needsApproval;
}

class NewDevice {
  const NewDevice({required this.id, required this.name, required this.askedAt});
  factory NewDevice.fromJson(Map<String, dynamic> json) => NewDevice(
    id: json['id'] as String,
    name: json['name'] as String,
    askedAt: json['askedAt'] as String,
  );
  final String id;
  final String name;
  final String askedAt;
}

class CodeFrom {
  const CodeFrom({required this.from});
  factory CodeFrom.fromJson(Map<String, dynamic> json) => CodeFrom(
    from: CodeSource.of(json['from'] as String),
  );
  final CodeSource from;
}

class OwnerCodeSent {
  const OwnerCodeSent({required this.from, required this.tail});
  factory OwnerCodeSent.fromJson(Map<String, dynamic> json) => OwnerCodeSent(
    from: CodeSource.of(json['from'] as String),
    tail: json['tail'] as String,
  );
  final CodeSource from;
  final String tail;
}

class OwnDevice {
  const OwnDevice({required this.askedAt, required this.managerName, required this.branchName, required this.branchPhone});
  factory OwnDevice.fromJson(Map<String, dynamic> json) => OwnDevice(
    askedAt: json['askedAt'] as String,
    managerName: json['managerName'] == null ? null : json['managerName'] as String,
    branchName: json['branchName'] == null ? null : json['branchName'] as String,
    branchPhone: json['branchPhone'] == null ? null : json['branchPhone'] as String,
  );
  final String askedAt;
  final String? managerName;
  final String? branchName;
  final String? branchPhone;
}

class OwnActivationPageNow {
  const OwnActivationPageNow({required this.linkedAt, required this.signedAt, required this.callTail, required this.branchName, required this.branchPhone});
  factory OwnActivationPageNow.fromJson(Map<String, dynamic> json) => OwnActivationPageNow(
    linkedAt: json['linkedAt'] == null ? null : json['linkedAt'] as String,
    signedAt: json['signedAt'] == null ? null : json['signedAt'] as String,
    callTail: json['callTail'] as String,
    branchName: json['branchName'] as String,
    branchPhone: json['branchPhone'] == null ? null : json['branchPhone'] as String,
  );
  final String? linkedAt;
  final String? signedAt;
  final String callTail;
  final String branchName;
  final String? branchPhone;
}

class OwnActivationPage {
  const OwnActivationPage({required this.now});
  factory OwnActivationPage.fromJson(Map<String, dynamic> json) => OwnActivationPage(
    now: json['now'] == null ? null : OwnActivationPageNow.fromJson(json['now'] as Map<String, dynamic>),
  );
  final OwnActivationPageNow? now;
}

class MemberStore {
  const MemberStore({required this.id, required this.name});
  factory MemberStore.fromJson(Map<String, dynamic> json) => MemberStore(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
  );
  final int id;
  final String name;
}

class MemberPlace {
  const MemberPlace({required this.memberId, required this.merchantName, required this.job});
  factory MemberPlace.fromJson(Map<String, dynamic> json) => MemberPlace(
    memberId: (json['memberId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    job: MemberJob.of(json['job'] as String),
  );
  final int memberId;
  final String merchantName;
  final MemberJob job;
}

class MemberInvite {
  const MemberInvite({required this.memberId, required this.merchantName, required this.job, required this.endsAt});
  factory MemberInvite.fromJson(Map<String, dynamic> json) => MemberInvite(
    memberId: (json['memberId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    job: MemberJob.of(json['job'] as String),
    endsAt: json['endsAt'] as String,
  );
  final int memberId;
  final String merchantName;
  final MemberJob job;
  final String endsAt;
}

class MemberNow {
  const MemberNow({required this.memberId, required this.merchantName, required this.job, required this.canText, required this.cannotText, required this.fullName, required this.merchantId, required this.isMerchantActive, required this.isHeld, required this.powers, required this.allStores, required this.stores, required this.onlyOwn, required this.governorates, required this.discountPerShipment, required this.discountPerDay, required this.allowOpen, required this.isPartner, required this.writerPass});
  factory MemberNow.fromJson(Map<String, dynamic> json) => MemberNow(
    memberId: (json['memberId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    job: MemberJob.of(json['job'] as String),
    canText: json['canText'] as String,
    cannotText: json['cannotText'] as String,
    fullName: json['fullName'] as String,
    merchantId: (json['merchantId'] as num).toInt(),
    isMerchantActive: json['isMerchantActive'] as bool,
    isHeld: json['isHeld'] as bool,
    powers: [for (final one in json['powers'] as List<dynamic>) MemberPower.of(one as String)],
    allStores: json['allStores'] as bool,
    stores: [for (final one in json['stores'] as List<dynamic>) MemberStore.fromJson(one as Map<String, dynamic>)],
    onlyOwn: json['onlyOwn'] as bool,
    governorates: [for (final one in json['governorates'] as List<dynamic>) Governorate.of(one as String)],
    discountPerShipment: (json['discountPerShipment'] as num).toInt(),
    discountPerDay: (json['discountPerDay'] as num).toInt(),
    allowOpen: json['allowOpen'] as bool,
    isPartner: json['isPartner'] as bool,
    writerPass: json['writerPass'] as String,
  );
  final int memberId;
  final String merchantName;
  final MemberJob job;
  final String canText;
  final String cannotText;
  final String fullName;
  final int merchantId;
  final bool isMerchantActive;
  final bool isHeld;
  final List<MemberPower> powers;
  final bool allStores;
  final List<MemberStore> stores;
  final bool onlyOwn;
  final List<Governorate> governorates;
  final int discountPerShipment;
  final int discountPerDay;
  final bool allowOpen;
  final bool isPartner;
  final String writerPass;
}

class MemberMe {
  const MemberMe({required this.phone, required this.places, required this.invites, required this.current});
  factory MemberMe.fromJson(Map<String, dynamic> json) => MemberMe(
    phone: json['phone'] as String,
    places: [for (final one in json['places'] as List<dynamic>) MemberPlace.fromJson(one as Map<String, dynamic>)],
    invites: [for (final one in json['invites'] as List<dynamic>) MemberInvite.fromJson(one as Map<String, dynamic>)],
    current: json['current'] == null ? null : MemberNow.fromJson(json['current'] as Map<String, dynamic>),
  );
  final String phone;
  final List<MemberPlace> places;
  final List<MemberInvite> invites;
  final MemberNow? current;
}

enum TeamMemberState {
  active('active'),
  invited('invited'),
  inviteEnded('invite_ended'),
  stopped('stopped'),
  unknown('');
  const TeamMemberState(this.code);
  final String code;
  static TeamMemberState of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

enum TeamMemberStopReason {
  team('team'),
  support('support'),
  idle('idle'),
  unknown('');
  const TeamMemberStopReason(this.code);
  final String code;
  static TeamMemberStopReason of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

class TeamMember {
  const TeamMember({required this.id, required this.fullName, required this.phone, required this.job, required this.powers, required this.allStores, required this.stores, required this.onlyOwn, required this.governorates, required this.discountPerShipment, required this.discountPerDay, required this.state, required this.stopReason, required this.lastSeenAt, required this.canText, required this.cannotText, required this.canManage});
  factory TeamMember.fromJson(Map<String, dynamic> json) => TeamMember(
    id: (json['id'] as num).toInt(),
    fullName: json['fullName'] as String,
    phone: json['phone'] as String,
    job: MemberJob.of(json['job'] as String),
    powers: [for (final one in json['powers'] as List<dynamic>) MemberPower.of(one as String)],
    allStores: json['allStores'] as bool,
    stores: [for (final one in json['stores'] as List<dynamic>) MemberStore.fromJson(one as Map<String, dynamic>)],
    onlyOwn: json['onlyOwn'] as bool,
    governorates: [for (final one in json['governorates'] as List<dynamic>) Governorate.of(one as String)],
    discountPerShipment: (json['discountPerShipment'] as num).toInt(),
    discountPerDay: (json['discountPerDay'] as num).toInt(),
    state: TeamMemberState.of(json['state'] as String),
    stopReason: json['stopReason'] == null ? null : TeamMemberStopReason.of(json['stopReason'] as String),
    lastSeenAt: json['lastSeenAt'] == null ? null : json['lastSeenAt'] as String,
    canText: json['canText'] as String,
    cannotText: json['cannotText'] as String,
    canManage: json['canManage'] as bool,
  );
  final int id;
  final String fullName;
  final String phone;
  final MemberJob job;
  final List<MemberPower> powers;
  final bool allStores;
  final List<MemberStore> stores;
  final bool onlyOwn;
  final List<Governorate> governorates;
  final int discountPerShipment;
  final int discountPerDay;
  final TeamMemberState state;
  final TeamMemberStopReason? stopReason;
  final String? lastSeenAt;
  final String canText;
  final String cannotText;
  final bool canManage;
}

class Team {
  const Team({required this.members, required this.jobs, required this.stores, required this.codeFrom});
  factory Team.fromJson(Map<String, dynamic> json) => Team(
    members: [for (final one in json['members'] as List<dynamic>) TeamMember.fromJson(one as Map<String, dynamic>)],
    jobs: [for (final one in json['jobs'] as List<dynamic>) MemberJob.of(one as String)],
    stores: [for (final one in json['stores'] as List<dynamic>) MemberStore.fromJson(one as Map<String, dynamic>)],
    codeFrom: CodeSource.of(json['codeFrom'] as String),
  );
  final List<TeamMember> members;
  final List<MemberJob> jobs;
  final List<MemberStore> stores;
  final CodeSource codeFrom;
}

class TeamLog {
  const TeamLog({required this.id, required this.at, required this.actorName, required this.action, required this.title, required this.entityLabel});
  factory TeamLog.fromJson(Map<String, dynamic> json) => TeamLog(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    actorName: json['actorName'] == null ? null : json['actorName'] as String,
    action: json['action'] as String,
    title: json['title'] as String,
    entityLabel: json['entityLabel'] == null ? null : json['entityLabel'] as String,
  );
  final int id;
  final String at;
  final String? actorName;
  final String action;
  final String title;
  final String? entityLabel;
}

class OwnNext {
  const OwnNext({required this.step, required this.text});
  factory OwnNext.fromJson(Map<String, dynamic> json) => OwnNext(
    step: OwnStep.of(json['step'] as String),
    text: json['text'] as String,
  );
  final OwnStep step;
  final String text;
}

class OwnShipmentRowParcel {
  const OwnShipmentRowParcel({required this.order, required this.no, required this.of});
  factory OwnShipmentRowParcel.fromJson(Map<String, dynamic> json) => OwnShipmentRowParcel(
    order: json['order'] as String,
    no: (json['no'] as num).toInt(),
    of: (json['of'] as num).toInt(),
  );
  final String order;
  final int no;
  final int of;
}

class OwnShipmentRow {
  const OwnShipmentRow({required this.number, required this.reference, required this.oldNumber, required this.fragile, required this.parcelSize, required this.recipientName, required this.recipientPhone, required this.governorate, required this.areaName, required this.storeName, required this.codAmount, required this.title, required this.tone, required this.place, required this.placeText, required this.next, required this.isHeldBack, required this.isPrinted, required this.stage, required this.need, required this.postponedTo, required this.courierName, required this.parcel, required this.createdAt, required this.statusChangedAt});
  factory OwnShipmentRow.fromJson(Map<String, dynamic> json) => OwnShipmentRow(
    number: json['number'] as String,
    reference: json['reference'] == null ? null : json['reference'] as String,
    oldNumber: json['oldNumber'] == null ? null : json['oldNumber'] as String,
    fragile: json['fragile'] as bool,
    parcelSize: json['parcelSize'] == null ? null : ParcelSize.of(json['parcelSize'] as String),
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    recipientPhone: json['recipientPhone'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    codAmount: (json['codAmount'] as num).toInt(),
    title: json['title'] as String,
    tone: OwnTone.of(json['tone'] as String),
    place: OwnPlace.of(json['place'] as String),
    placeText: json['placeText'] as String,
    next: json['next'] == null ? null : OwnNext.fromJson(json['next'] as Map<String, dynamic>),
    isHeldBack: json['isHeldBack'] as bool,
    isPrinted: json['isPrinted'] as bool,
    stage: json['stage'] == null ? null : OwnStage.of(json['stage'] as String),
    need: json['need'] == null ? null : OwnNeed.of(json['need'] as String),
    postponedTo: json['postponedTo'] == null ? null : json['postponedTo'] as String,
    courierName: json['courierName'] == null ? null : json['courierName'] as String,
    parcel: json['parcel'] == null ? null : OwnShipmentRowParcel.fromJson(json['parcel'] as Map<String, dynamic>),
    createdAt: json['createdAt'] as String,
    statusChangedAt: json['statusChangedAt'] as String,
  );
  final String number;
  final String? reference;
  final String? oldNumber;
  final bool fragile;
  final ParcelSize? parcelSize;
  final String? recipientName;
  final String recipientPhone;
  final Governorate governorate;
  final String? areaName;
  final String? storeName;
  final int codAmount;
  final String title;
  final OwnTone tone;
  final OwnPlace place;
  final String placeText;
  final OwnNext? next;
  final bool isHeldBack;
  final bool isPrinted;
  final OwnStage? stage;
  final OwnNeed? need;
  final String? postponedTo;
  final String? courierName;
  final OwnShipmentRowParcel? parcel;
  final String createdAt;
  final String statusChangedAt;
}

class OwnShipmentCounts {
  const OwnShipmentCounts({required this.needs, required this.running, required this.returning, required this.deliveredToday, required this.yours, required this.company, required this.courier, required this.heldBack, required this.unprinted});
  factory OwnShipmentCounts.fromJson(Map<String, dynamic> json) => OwnShipmentCounts(
    needs: (json['needs'] as num).toInt(),
    running: (json['running'] as num).toInt(),
    returning: (json['returning'] as num).toInt(),
    deliveredToday: (json['deliveredToday'] as num).toInt(),
    yours: (json['yours'] as num).toInt(),
    company: (json['company'] as num).toInt(),
    courier: (json['courier'] as num).toInt(),
    heldBack: (json['heldBack'] as num).toInt(),
    unprinted: (json['unprinted'] as num).toInt(),
  );
  final int needs;
  final int running;
  final int returning;
  final int deliveredToday;
  final int yours;
  final int company;
  final int courier;
  final int heldBack;
  final int unprinted;
}

class OwnShipmentStep {
  const OwnShipmentStep({required this.at, required this.title, required this.by});
  factory OwnShipmentStep.fromJson(Map<String, dynamic> json) => OwnShipmentStep(
    at: json['at'] as String,
    title: json['title'] as String,
    by: json['by'] == null ? null : json['by'] as String,
  );
  final String at;
  final String title;
  final String? by;
}

class OwnChange {
  const OwnChange({required this.id, required this.kind, required this.before, required this.after, required this.text, required this.tone, required this.mayWithdraw});
  factory OwnChange.fromJson(Map<String, dynamic> json) => OwnChange(
    id: (json['id'] as num).toInt(),
    kind: ChangeKind.of(json['kind'] as String),
    before: json['before'] == null ? null : json['before'] as String,
    after: json['after'] == null ? null : json['after'] as String,
    text: json['text'] as String,
    tone: OwnTone.of(json['tone'] as String),
    mayWithdraw: json['mayWithdraw'] as bool,
  );
  final int id;
  final ChangeKind kind;
  final String? before;
  final String? after;
  final String text;
  final OwnTone tone;
  final bool mayWithdraw;
}

class OwnChangeOption {
  const OwnChangeOption({required this.kind, required this.way, required this.why});
  factory OwnChangeOption.fromJson(Map<String, dynamic> json) => OwnChangeOption(
    kind: ChangeKind.of(json['kind'] as String),
    way: ChangeWay.of(json['way'] as String),
    why: json['why'] == null ? null : json['why'] as String,
  );
  final ChangeKind kind;
  final ChangeWay way;
  final String? why;
}

class OwnChangeDates {
  const OwnChangeDates({required this.from, required this.until});
  factory OwnChangeDates.fromJson(Map<String, dynamic> json) => OwnChangeDates(
    from: json['from'] as String,
    until: json['until'] == null ? null : json['until'] as String,
  );
  final String from;
  final String? until;
}

class CodeSent {
  const CodeSent({required this.tail});
  factory CodeSent.fromJson(Map<String, dynamic> json) => CodeSent(
    tail: json['tail'] as String,
  );
  final String tail;
}

class OwnShipmentParcel {
  const OwnShipmentParcel({required this.order, required this.no, required this.of});
  factory OwnShipmentParcel.fromJson(Map<String, dynamic> json) => OwnShipmentParcel(
    order: json['order'] as String,
    no: (json['no'] as num).toInt(),
    of: (json['of'] as num).toInt(),
  );
  final String order;
  final int no;
  final int of;
}

class OwnShipmentGood {
  const OwnShipmentGood({required this.goodId, required this.name, required this.count});
  factory OwnShipmentGood.fromJson(Map<String, dynamic> json) => OwnShipmentGood(
    goodId: (json['goodId'] as num).toInt(),
    name: json['name'] as String,
    count: (json['count'] as num).toInt(),
  );
  final int goodId;
  final String name;
  final int count;
}

enum OwnShipmentSiblingStatus {
  newValue('new'),
  pickedUp('picked_up'),
  atWarehouse('at_warehouse'),
  inTransit('in_transit'),
  outForDelivery('out_for_delivery'),
  delivered('delivered'),
  partiallyDelivered('partially_delivered'),
  returned('returned'),
  lost('lost'),
  cancelled('cancelled'),
  unknown('');
  const OwnShipmentSiblingStatus(this.code);
  final String code;
  static OwnShipmentSiblingStatus of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

class OwnShipmentSibling {
  const OwnShipmentSibling({required this.number, required this.no, required this.status, required this.title, required this.codAmount, required this.fee});
  factory OwnShipmentSibling.fromJson(Map<String, dynamic> json) => OwnShipmentSibling(
    number: json['number'] as String,
    no: (json['no'] as num).toInt(),
    status: OwnShipmentSiblingStatus.of(json['status'] as String),
    title: json['title'] as String,
    codAmount: (json['codAmount'] as num).toInt(),
    fee: json['fee'] == null ? null : (json['fee'] as num).toInt(),
  );
  final String number;
  final int no;
  final OwnShipmentSiblingStatus status;
  final String title;
  final int codAmount;
  final int? fee;
}

class OwnShipmentBack {
  const OwnShipmentBack({required this.why, required this.paidByCustomer, required this.owed, required this.isCharged});
  factory OwnShipmentBack.fromJson(Map<String, dynamic> json) => OwnShipmentBack(
    why: json['why'] == null ? null : json['why'] as String,
    paidByCustomer: json['paidByCustomer'] == null ? null : (json['paidByCustomer'] as num).toInt(),
    owed: json['owed'] == null ? null : (json['owed'] as num).toInt(),
    isCharged: json['isCharged'] as bool,
  );
  final String? why;
  final int? paidByCustomer;
  final int? owed;
  final bool isCharged;
}

class OwnShipmentDue {
  const OwnShipmentDue({required this.place, required this.payoutId});
  factory OwnShipmentDue.fromJson(Map<String, dynamic> json) => OwnShipmentDue(
    place: DuePlace.of(json['place'] as String),
    payoutId: json['payoutId'] == null ? null : (json['payoutId'] as num).toInt(),
  );
  final DuePlace place;
  final int? payoutId;
}

class OwnShipment {
  const OwnShipment({required this.number, required this.reference, required this.oldNumber, required this.fragile, required this.parcelSize, required this.recipientName, required this.recipientPhone, required this.governorate, required this.areaName, required this.storeName, required this.codAmount, required this.title, required this.tone, required this.place, required this.placeText, required this.next, required this.isHeldBack, required this.isPrinted, required this.stage, required this.need, required this.postponedTo, required this.courierName, required this.parcel, required this.createdAt, required this.statusChangedAt, required this.channelId, required this.channelName, required this.storeId, required this.areaId, required this.address, required this.recipientPhone2, required this.declaredValue, required this.pieces, required this.description, required this.goods, required this.notes, required this.allowOpen, required this.fee, required this.net, required this.siblings, required this.steps, required this.customerText, required this.mayEdit, required this.mayReport, required this.mayPrint, required this.photos, required this.mayPhoto, required this.changes, required this.options, required this.dates, required this.amount, required this.back, required this.due});
  factory OwnShipment.fromJson(Map<String, dynamic> json) => OwnShipment(
    number: json['number'] as String,
    reference: json['reference'] == null ? null : json['reference'] as String,
    oldNumber: json['oldNumber'] == null ? null : json['oldNumber'] as String,
    fragile: json['fragile'] as bool,
    parcelSize: json['parcelSize'] == null ? null : ParcelSize.of(json['parcelSize'] as String),
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    recipientPhone: json['recipientPhone'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    codAmount: (json['codAmount'] as num).toInt(),
    title: json['title'] as String,
    tone: OwnTone.of(json['tone'] as String),
    place: OwnPlace.of(json['place'] as String),
    placeText: json['placeText'] as String,
    next: json['next'] == null ? null : OwnNext.fromJson(json['next'] as Map<String, dynamic>),
    isHeldBack: json['isHeldBack'] as bool,
    isPrinted: json['isPrinted'] as bool,
    stage: json['stage'] == null ? null : OwnStage.of(json['stage'] as String),
    need: json['need'] == null ? null : OwnNeed.of(json['need'] as String),
    postponedTo: json['postponedTo'] == null ? null : json['postponedTo'] as String,
    courierName: json['courierName'] == null ? null : json['courierName'] as String,
    parcel: json['parcel'] == null ? null : OwnShipmentParcel.fromJson(json['parcel'] as Map<String, dynamic>),
    createdAt: json['createdAt'] as String,
    statusChangedAt: json['statusChangedAt'] as String,
    channelId: json['channelId'] == null ? null : (json['channelId'] as num).toInt(),
    channelName: json['channelName'] == null ? null : json['channelName'] as String,
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    areaId: json['areaId'] == null ? null : (json['areaId'] as num).toInt(),
    address: json['address'] as String,
    recipientPhone2: json['recipientPhone2'] == null ? null : json['recipientPhone2'] as String,
    declaredValue: json['declaredValue'] == null ? null : (json['declaredValue'] as num).toInt(),
    pieces: (json['pieces'] as num).toInt(),
    description: json['description'] == null ? null : json['description'] as String,
    goods: [for (final one in json['goods'] as List<dynamic>) OwnShipmentGood.fromJson(one as Map<String, dynamic>)],
    notes: json['notes'] == null ? null : json['notes'] as String,
    allowOpen: json['allowOpen'] as bool,
    fee: json['fee'] == null ? null : (json['fee'] as num).toInt(),
    net: json['net'] == null ? null : (json['net'] as num).toInt(),
    siblings: [for (final one in json['siblings'] as List<dynamic>) OwnShipmentSibling.fromJson(one as Map<String, dynamic>)],
    steps: [for (final one in json['steps'] as List<dynamic>) OwnShipmentStep.fromJson(one as Map<String, dynamic>)],
    customerText: json['customerText'] == null ? null : json['customerText'] as String,
    mayEdit: json['mayEdit'] as bool,
    mayReport: json['mayReport'] as bool,
    mayPrint: json['mayPrint'] as bool,
    photos: [for (final one in json['photos'] as List<dynamic>) Photo.fromJson(one as Map<String, dynamic>)],
    mayPhoto: json['mayPhoto'] as bool,
    changes: [for (final one in json['changes'] as List<dynamic>) OwnChange.fromJson(one as Map<String, dynamic>)],
    options: [for (final one in json['options'] as List<dynamic>) OwnChangeOption.fromJson(one as Map<String, dynamic>)],
    dates: OwnChangeDates.fromJson(json['dates'] as Map<String, dynamic>),
    amount: OwnAmount.fromJson(json['amount'] as Map<String, dynamic>),
    back: json['back'] == null ? null : OwnShipmentBack.fromJson(json['back'] as Map<String, dynamic>),
    due: json['due'] == null ? null : OwnShipmentDue.fromJson(json['due'] as Map<String, dynamic>),
  );
  final String number;
  final String? reference;
  final String? oldNumber;
  final bool fragile;
  final ParcelSize? parcelSize;
  final String? recipientName;
  final String recipientPhone;
  final Governorate governorate;
  final String? areaName;
  final String? storeName;
  final int codAmount;
  final String title;
  final OwnTone tone;
  final OwnPlace place;
  final String placeText;
  final OwnNext? next;
  final bool isHeldBack;
  final bool isPrinted;
  final OwnStage? stage;
  final OwnNeed? need;
  final String? postponedTo;
  final String? courierName;
  final OwnShipmentParcel? parcel;
  final String createdAt;
  final String statusChangedAt;
  final int? channelId;
  final String? channelName;
  final int? storeId;
  final int? areaId;
  final String address;
  final String? recipientPhone2;
  final int? declaredValue;
  final int pieces;
  final String? description;
  final List<OwnShipmentGood> goods;
  final String? notes;
  final bool allowOpen;
  final int? fee;
  final int? net;
  final List<OwnShipmentSibling> siblings;
  final List<OwnShipmentStep> steps;
  final String? customerText;
  final bool mayEdit;
  final bool mayReport;
  final bool mayPrint;
  final List<Photo> photos;
  final bool mayPhoto;
  final List<OwnChange> changes;
  final List<OwnChangeOption> options;
  final OwnChangeDates dates;
  final OwnAmount amount;
  final OwnShipmentBack? back;
  final OwnShipmentDue? due;
}

class OwnOrderTemplate {
  const OwnOrderTemplate({required this.storeId, required this.name, required this.description, required this.pieces, required this.codAmount, required this.fragile, required this.parcelSize, required this.channelId, required this.id, required this.addsFee});
  factory OwnOrderTemplate.fromJson(Map<String, dynamic> json) => OwnOrderTemplate(
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    name: json['name'] as String,
    description: json['description'] == null ? null : json['description'] as String,
    pieces: (json['pieces'] as num).toInt(),
    codAmount: (json['codAmount'] as num).toInt(),
    fragile: json['fragile'] as bool,
    parcelSize: json['parcelSize'] == null ? null : ParcelSize.of(json['parcelSize'] as String),
    channelId: json['channelId'] == null ? null : (json['channelId'] as num).toInt(),
    id: (json['id'] as num).toInt(),
    addsFee: json['addsFee'] as bool,
  );
  final int? storeId;
  final String name;
  final String? description;
  final int pieces;
  final int codAmount;
  final bool fragile;
  final ParcelSize? parcelSize;
  final int? channelId;
  final int id;
  final bool addsFee;
}

class OwnSalesChannel {
  const OwnSalesChannel({required this.storeId, required this.name, required this.id});
  factory OwnSalesChannel.fromJson(Map<String, dynamic> json) => OwnSalesChannel(
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    name: json['name'] as String,
    id: (json['id'] as num).toInt(),
  );
  final int? storeId;
  final String name;
  final int id;
}

class OwnOrderPresets {
  const OwnOrderPresets({required this.templates, required this.channels});
  factory OwnOrderPresets.fromJson(Map<String, dynamic> json) => OwnOrderPresets(
    templates: [for (final one in json['templates'] as List<dynamic>) OwnOrderTemplate.fromJson(one as Map<String, dynamic>)],
    channels: [for (final one in json['channels'] as List<dynamic>) OwnSalesChannel.fromJson(one as Map<String, dynamic>)],
  );
  final List<OwnOrderTemplate> templates;
  final List<OwnSalesChannel> channels;
}

class AssistantChange {
  const AssistantChange({required this.id, required this.number, required this.recipientName, required this.areaName, required this.kind, required this.before, required this.after, required this.way, required this.why, required this.state, required this.outcome, required this.isPending});
  factory AssistantChange.fromJson(Map<String, dynamic> json) => AssistantChange(
    id: json['id'] as String,
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    kind: ChangeKind.of(json['kind'] as String),
    before: json['before'] == null ? null : json['before'] as String,
    after: json['after'] == null ? null : json['after'] as String,
    way: ChangeWay.of(json['way'] as String),
    why: json['why'] == null ? null : json['why'] as String,
    state: AssistantChangeState.of(json['state'] as String),
    outcome: json['outcome'] == null ? null : json['outcome'] as String,
    isPending: json['isPending'] as bool,
  );
  final String id;
  final String number;
  final String? recipientName;
  final String? areaName;
  final ChangeKind kind;
  final String? before;
  final String? after;
  final ChangeWay way;
  final String? why;
  final AssistantChangeState state;
  final String? outcome;
  final bool isPending;
}

class AssistantParcel {
  const AssistantParcel({required this.number, required this.recipientName, required this.areaName, required this.title, required this.tone, required this.postponedTo});
  factory AssistantParcel.fromJson(Map<String, dynamic> json) => AssistantParcel(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    title: json['title'] as String,
    tone: OwnTone.of(json['tone'] as String),
    postponedTo: json['postponedTo'] == null ? null : json['postponedTo'] as String,
  );
  final String number;
  final String? recipientName;
  final String? areaName;
  final String title;
  final OwnTone tone;
  final String? postponedTo;
}

class AssistantDoor {
  const AssistantDoor({required this.screen, required this.number});
  factory AssistantDoor.fromJson(Map<String, dynamic> json) => AssistantDoor(
    screen: AssistantScreen.of(json['screen'] as String),
    number: json['number'] == null ? null : json['number'] as String,
  );
  final AssistantScreen screen;
  final String? number;
}

class AssistantFact {
  const AssistantFact({required this.shipment, required this.opens, required this.ticketId});
  factory AssistantFact.fromJson(Map<String, dynamic> json) => AssistantFact(
    shipment: json['shipment'] == null ? null : AssistantParcel.fromJson(json['shipment'] as Map<String, dynamic>),
    opens: json['opens'] == null ? null : AssistantDoor.fromJson(json['opens'] as Map<String, dynamic>),
    ticketId: json['ticketId'] == null ? null : (json['ticketId'] as num).toInt(),
  );
  final AssistantParcel? shipment;
  final AssistantDoor? opens;
  final int? ticketId;
}

class AssistantMessage {
  const AssistantMessage({required this.id, required this.at, required this.isMine, required this.text, required this.facts, required this.changes});
  factory AssistantMessage.fromJson(Map<String, dynamic> json) => AssistantMessage(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    isMine: json['isMine'] as bool,
    text: json['text'] as String,
    facts: [for (final one in json['facts'] as List<dynamic>) AssistantFact.fromJson(one as Map<String, dynamic>)],
    changes: [for (final one in json['changes'] as List<dynamic>) AssistantChange.fromJson(one as Map<String, dynamic>)],
  );
  final int id;
  final String at;
  final bool isMine;
  final String text;
  final List<AssistantFact> facts;
  final List<AssistantChange> changes;
}

class AssistantChat {
  const AssistantChat({required this.isReady, required this.messages});
  factory AssistantChat.fromJson(Map<String, dynamic> json) => AssistantChat(
    isReady: json['isReady'] as bool,
    messages: [for (final one in json['messages'] as List<dynamic>) AssistantMessage.fromJson(one as Map<String, dynamic>)],
  );
  final bool isReady;
  final List<AssistantMessage> messages;
}

class OwnTicketCard {
  const OwnTicketCard({required this.change});
  factory OwnTicketCard.fromJson(Map<String, dynamic> json) => OwnTicketCard(
    change: json['change'] == null ? null : AssistantChange.fromJson(json['change'] as Map<String, dynamic>),
  );
  final AssistantChange? change;
}

class OwnAmountAsk {
  const OwnAmountAsk({required this.id, required this.number, required this.recipientName, required this.description, required this.before, required this.after, required this.kind, required this.back, required this.net, required this.text, required this.askedAt, required this.dueAt, required this.overLimit, required this.ownerName});
  factory OwnAmountAsk.fromJson(Map<String, dynamic> json) => OwnAmountAsk(
    id: (json['id'] as num).toInt(),
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    description: json['description'] == null ? null : json['description'] as String,
    before: (json['before'] as num).toInt(),
    after: (json['after'] as num).toInt(),
    kind: AmountKind.of(json['kind'] as String),
    back: json['back'] == null ? null : json['back'] as String,
    net: json['net'] == null ? null : (json['net'] as num).toInt(),
    text: json['text'] as String,
    askedAt: json['askedAt'] as String,
    dueAt: json['dueAt'] == null ? null : json['dueAt'] as String,
    overLimit: json['overLimit'] == null ? null : json['overLimit'] as String,
    ownerName: json['ownerName'] as String,
  );
  final int id;
  final String number;
  final String? recipientName;
  final String? description;
  final int before;
  final int after;
  final AmountKind kind;
  final String? back;
  final int? net;
  final String text;
  final String askedAt;
  final String? dueAt;
  final String? overLimit;
  final String ownerName;
}

class OwnAmount {
  const OwnAmount({required this.mayAsk, required this.text, required this.tone, required this.ask});
  factory OwnAmount.fromJson(Map<String, dynamic> json) => OwnAmount(
    mayAsk: json['mayAsk'] as bool,
    text: json['text'] == null ? null : json['text'] as String,
    tone: OwnTone.of(json['tone'] as String),
    ask: json['ask'] == null ? null : OwnAmountAsk.fromJson(json['ask'] as Map<String, dynamic>),
  );
  final bool mayAsk;
  final String? text;
  final OwnTone tone;
  final OwnAmountAsk? ask;
}

class MerchantRules {
  const MerchantRules({required this.allowOpen, required this.allowPartial, required this.minPercent});
  factory MerchantRules.fromJson(Map<String, dynamic> json) => MerchantRules(
    allowOpen: json['allowOpen'] as bool,
    allowPartial: json['allowPartial'] as bool,
    minPercent: json['minPercent'] == null ? null : (json['minPercent'] as num).toInt(),
  );
  final bool allowOpen;
  final bool allowPartial;
  final int? minPercent;
}

class GoodsAsked {
  const GoodsAsked({required this.value, required this.photo, required this.from, required this.to});
  factory GoodsAsked.fromJson(Map<String, dynamic> json) => GoodsAsked(
    value: GoodsAsk.of(json['value'] as String),
    photo: GoodsAsk.of(json['photo'] as String),
    from: (json['from'] as num).toInt(),
    to: (json['to'] as num).toInt(),
  );
  final GoodsAsk value;
  final GoodsAsk photo;
  final int from;
  final int to;
}

class LateShipment {
  const LateShipment({required this.id, required this.memberName, required this.writtenAt, required this.storeName, required this.recipientName, required this.recipientPhone, required this.governorate, required this.areaName, required this.address, required this.codAmount, required this.pieces});
  factory LateShipment.fromJson(Map<String, dynamic> json) => LateShipment(
    id: (json['id'] as num).toInt(),
    memberName: json['memberName'] as String,
    writtenAt: json['writtenAt'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    recipientName: json['recipientName'] as String,
    recipientPhone: json['recipientPhone'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaName: json['areaName'] as String,
    address: json['address'] as String,
    codAmount: (json['codAmount'] as num).toInt(),
    pieces: (json['pieces'] as num).toInt(),
  );
  final int id;
  final String memberName;
  final String writtenAt;
  final String? storeName;
  final String recipientName;
  final String recipientPhone;
  final Governorate governorate;
  final String areaName;
  final String address;
  final int codAmount;
  final int pieces;
}

class UploadSummary {
  const UploadSummary({required this.id, required this.name, required this.storeId, required this.storeName, required this.byName, required this.createdAt, required this.rows, required this.ready, required this.doubtful, required this.refused, required this.created});
  factory UploadSummary.fromJson(Map<String, dynamic> json) => UploadSummary(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    byName: json['byName'] as String,
    createdAt: json['createdAt'] as String,
    rows: (json['rows'] as num).toInt(),
    ready: (json['ready'] as num).toInt(),
    doubtful: (json['doubtful'] as num).toInt(),
    refused: (json['refused'] as num).toInt(),
    created: (json['created'] as num).toInt(),
  );
  final int id;
  final String name;
  final int? storeId;
  final String? storeName;
  final String byName;
  final String createdAt;
  final int rows;
  final int ready;
  final int doubtful;
  final int refused;
  final int created;
}

class UploadRowValue {
  const UploadRowValue({required this.field, required this.text});
  factory UploadRowValue.fromJson(Map<String, dynamic> json) => UploadRowValue(
    field: UploadField.of(json['field'] as String),
    text: json['text'] as String,
  );
  final UploadField field;
  final String text;
}

class UploadRow {
  const UploadRow({required this.line, required this.name, required this.phone, required this.text, required this.values});
  factory UploadRow.fromJson(Map<String, dynamic> json) => UploadRow(
    line: (json['line'] as num).toInt(),
    name: json['name'] == null ? null : json['name'] as String,
    phone: json['phone'] == null ? null : json['phone'] as String,
    text: json['text'] as String,
    values: [for (final one in json['values'] as List<dynamic>) UploadRowValue.fromJson(one as Map<String, dynamic>)],
  );
  final int line;
  final String? name;
  final String? phone;
  final String text;
  final List<UploadRowValue> values;
}

class UploadColumn {
  const UploadColumn({required this.field, required this.column});
  factory UploadColumn.fromJson(Map<String, dynamic> json) => UploadColumn(
    field: UploadField.of(json['field'] as String),
    column: (json['column'] as num).toInt(),
  );
  final UploadField field;
  final int column;
}

class UploadReadyRow {
  const UploadReadyRow({required this.line, required this.name, required this.phone, required this.governorate, required this.areaName, required this.amount});
  factory UploadReadyRow.fromJson(Map<String, dynamic> json) => UploadReadyRow(
    line: (json['line'] as num).toInt(),
    name: json['name'] == null ? null : json['name'] as String,
    phone: json['phone'] == null ? null : json['phone'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    amount: (json['amount'] as num).toInt(),
  );
  final int line;
  final String? name;
  final String? phone;
  final Governorate governorate;
  final String? areaName;
  final int amount;
}

class Upload {
  const Upload({required this.id, required this.name, required this.storeId, required this.storeName, required this.byName, required this.createdAt, required this.rows, required this.ready, required this.doubtful, required this.refused, required this.created, required this.headers, required this.columns, required this.missing, required this.inThousands, required this.asksThousands, required this.withoutArea, required this.readyAmount, required this.readyRows, required this.refusedRows, required this.doubtfulRows});
  factory Upload.fromJson(Map<String, dynamic> json) => Upload(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    byName: json['byName'] as String,
    createdAt: json['createdAt'] as String,
    rows: (json['rows'] as num).toInt(),
    ready: (json['ready'] as num).toInt(),
    doubtful: (json['doubtful'] as num).toInt(),
    refused: (json['refused'] as num).toInt(),
    created: (json['created'] as num).toInt(),
    headers: [for (final one in json['headers'] as List<dynamic>) one as String],
    columns: [for (final one in json['columns'] as List<dynamic>) UploadColumn.fromJson(one as Map<String, dynamic>)],
    missing: [for (final one in json['missing'] as List<dynamic>) UploadField.of(one as String)],
    inThousands: json['inThousands'] as bool,
    asksThousands: json['asksThousands'] as bool,
    withoutArea: (json['withoutArea'] as num).toInt(),
    readyAmount: (json['readyAmount'] as num).toInt(),
    readyRows: [for (final one in json['readyRows'] as List<dynamic>) UploadReadyRow.fromJson(one as Map<String, dynamic>)],
    refusedRows: [for (final one in json['refusedRows'] as List<dynamic>) UploadRow.fromJson(one as Map<String, dynamic>)],
    doubtfulRows: [for (final one in json['doubtfulRows'] as List<dynamic>) UploadRow.fromJson(one as Map<String, dynamic>)],
  );
  final int id;
  final String name;
  final int? storeId;
  final String? storeName;
  final String byName;
  final String createdAt;
  final int rows;
  final int ready;
  final int doubtful;
  final int refused;
  final int created;
  final List<String> headers;
  final List<UploadColumn> columns;
  final List<UploadField> missing;
  final bool inThousands;
  final bool asksThousands;
  final int withoutArea;
  final int readyAmount;
  final List<UploadReadyRow> readyRows;
  final List<UploadRow> refusedRows;
  final List<UploadRow> doubtfulRows;
}

class UploadProgress {
  const UploadProgress({required this.created, required this.left});
  factory UploadProgress.fromJson(Map<String, dynamic> json) => UploadProgress(
    created: (json['created'] as num).toInt(),
    left: (json['left'] as num).toInt(),
  );
  final int created;
  final int left;
}

class OwnArea {
  const OwnArea({required this.id, required this.name, required this.governorate});
  factory OwnArea.fromJson(Map<String, dynamic> json) => OwnArea(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
    governorate: Governorate.of(json['governorate'] as String),
  );
  final int id;
  final String name;
  final Governorate governorate;
}

class OwnFeesGroup {
  const OwnFeesGroup({required this.fee, required this.areaIds});
  factory OwnFeesGroup.fromJson(Map<String, dynamic> json) => OwnFeesGroup(
    fee: (json['fee'] as num).toInt(),
    areaIds: [for (final one in json['areaIds'] as List<dynamic>) (one as num).toInt()],
  );
  final int fee;
  final List<int> areaIds;
}

class OwnFees {
  const OwnFees({required this.storeId, required this.groups});
  factory OwnFees.fromJson(Map<String, dynamic> json) => OwnFees(
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    groups: [for (final one in json['groups'] as List<dynamic>) OwnFeesGroup.fromJson(one as Map<String, dynamic>)],
  );
  final int? storeId;
  final List<OwnFeesGroup> groups;
}

class OwnPrices {
  const OwnPrices({required this.storeId, required this.storeName, required this.branchName, required this.agreedUntil, required this.governorates});
  factory OwnPrices.fromJson(Map<String, dynamic> json) => OwnPrices(
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    branchName: json['branchName'] as String,
    agreedUntil: json['agreedUntil'] == null ? null : json['agreedUntil'] as String,
    governorates: [for (final one in json['governorates'] as List<dynamic>) OwnGovernoratePrice.fromJson(one as Map<String, dynamic>)],
  );
  final int? storeId;
  final String? storeName;
  final String branchName;
  final String? agreedUntil;
  final List<OwnGovernoratePrice> governorates;
}

class OwnGovernoratePriceCenter {
  const OwnGovernoratePriceCenter({required this.fee, required this.returnFee, required this.isAgreed});
  factory OwnGovernoratePriceCenter.fromJson(Map<String, dynamic> json) => OwnGovernoratePriceCenter(
    fee: (json['fee'] as num).toInt(),
    returnFee: (json['returnFee'] as num).toInt(),
    isAgreed: json['isAgreed'] as bool,
  );
  final int fee;
  final int returnFee;
  final bool isAgreed;
}

class OwnGovernoratePriceOutskirts {
  const OwnGovernoratePriceOutskirts({required this.fee, required this.returnFee, required this.isAgreed});
  factory OwnGovernoratePriceOutskirts.fromJson(Map<String, dynamic> json) => OwnGovernoratePriceOutskirts(
    fee: (json['fee'] as num).toInt(),
    returnFee: (json['returnFee'] as num).toInt(),
    isAgreed: json['isAgreed'] as bool,
  );
  final int fee;
  final int returnFee;
  final bool isAgreed;
}

class OwnGovernoratePriceArea {
  const OwnGovernoratePriceArea({required this.name, required this.fee, required this.returnFee, required this.isAgreed});
  factory OwnGovernoratePriceArea.fromJson(Map<String, dynamic> json) => OwnGovernoratePriceArea(
    name: json['name'] as String,
    fee: (json['fee'] as num).toInt(),
    returnFee: (json['returnFee'] as num).toInt(),
    isAgreed: json['isAgreed'] as bool,
  );
  final String name;
  final int fee;
  final int returnFee;
  final bool isAgreed;
}

class OwnGovernoratePrice {
  const OwnGovernoratePrice({required this.governorate, required this.center, required this.outskirts, required this.areas});
  factory OwnGovernoratePrice.fromJson(Map<String, dynamic> json) => OwnGovernoratePrice(
    governorate: Governorate.of(json['governorate'] as String),
    center: json['center'] == null ? null : OwnGovernoratePriceCenter.fromJson(json['center'] as Map<String, dynamic>),
    outskirts: json['outskirts'] == null ? null : OwnGovernoratePriceOutskirts.fromJson(json['outskirts'] as Map<String, dynamic>),
    areas: [for (final one in json['areas'] as List<dynamic>) OwnGovernoratePriceArea.fromJson(one as Map<String, dynamic>)],
  );
  final Governorate governorate;
  final OwnGovernoratePriceCenter? center;
  final OwnGovernoratePriceOutskirts? outskirts;
  final List<OwnGovernoratePriceArea> areas;
}

class OwnCustomer {
  const OwnCustomer({required this.phone, required this.name, required this.governorate, required this.areaName, required this.orders, required this.arrived, required this.returned, required this.lastAt, required this.lastNumber});
  factory OwnCustomer.fromJson(Map<String, dynamic> json) => OwnCustomer(
    phone: json['phone'] as String,
    name: json['name'] == null ? null : json['name'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    orders: (json['orders'] as num).toInt(),
    arrived: (json['arrived'] as num).toInt(),
    returned: (json['returned'] as num).toInt(),
    lastAt: json['lastAt'] as String,
    lastNumber: json['lastNumber'] as String,
  );
  final String phone;
  final String? name;
  final Governorate governorate;
  final String? areaName;
  final int orders;
  final int arrived;
  final int returned;
  final String lastAt;
  final String lastNumber;
}

class OwnBusinessReportReason {
  const OwnBusinessReportReason({required this.reason, required this.text, required this.count});
  factory OwnBusinessReportReason.fromJson(Map<String, dynamic> json) => OwnBusinessReportReason(
    reason: json['reason'] == null ? null : FailureReason.of(json['reason'] as String),
    text: json['text'] as String,
    count: (json['count'] as num).toInt(),
  );
  final FailureReason? reason;
  final String text;
  final int count;
}

class OwnBusinessReportGovernorate {
  const OwnBusinessReportGovernorate({required this.governorate, required this.created, required this.arrived, required this.returned});
  factory OwnBusinessReportGovernorate.fromJson(Map<String, dynamic> json) => OwnBusinessReportGovernorate(
    governorate: Governorate.of(json['governorate'] as String),
    created: (json['created'] as num).toInt(),
    arrived: (json['arrived'] as num).toInt(),
    returned: (json['returned'] as num).toInt(),
  );
  final Governorate governorate;
  final int created;
  final int arrived;
  final int returned;
}

class OwnBusinessReportChannel {
  const OwnBusinessReportChannel({required this.channelId, required this.channelName, required this.storeName, required this.pieces, required this.collected, required this.created, required this.arrived, required this.returned});
  factory OwnBusinessReportChannel.fromJson(Map<String, dynamic> json) => OwnBusinessReportChannel(
    channelId: json['channelId'] == null ? null : (json['channelId'] as num).toInt(),
    channelName: json['channelName'] == null ? null : json['channelName'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    pieces: (json['pieces'] as num).toInt(),
    collected: (json['collected'] as num).toInt(),
    created: (json['created'] as num).toInt(),
    arrived: (json['arrived'] as num).toInt(),
    returned: (json['returned'] as num).toInt(),
  );
  final int? channelId;
  final String? channelName;
  final String? storeName;
  final int pieces;
  final int collected;
  final int created;
  final int arrived;
  final int returned;
}

class OwnBusinessReportStore {
  const OwnBusinessReportStore({required this.storeId, required this.storeName, required this.created, required this.arrived, required this.returned});
  factory OwnBusinessReportStore.fromJson(Map<String, dynamic> json) => OwnBusinessReportStore(
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    created: (json['created'] as num).toInt(),
    arrived: (json['arrived'] as num).toInt(),
    returned: (json['returned'] as num).toInt(),
  );
  final int? storeId;
  final String? storeName;
  final int created;
  final int arrived;
  final int returned;
}

class OwnBusinessReport {
  const OwnBusinessReport({required this.created, required this.arrived, required this.returned, required this.running, required this.cancelled, required this.lost, required this.arrivedPerHundred, required this.collected, required this.fees, required this.net, required this.reasons, required this.governorates, required this.channels, required this.stores});
  factory OwnBusinessReport.fromJson(Map<String, dynamic> json) => OwnBusinessReport(
    created: (json['created'] as num).toInt(),
    arrived: (json['arrived'] as num).toInt(),
    returned: (json['returned'] as num).toInt(),
    running: (json['running'] as num).toInt(),
    cancelled: (json['cancelled'] as num).toInt(),
    lost: (json['lost'] as num).toInt(),
    arrivedPerHundred: json['arrivedPerHundred'] == null ? null : (json['arrivedPerHundred'] as num).toInt(),
    collected: (json['collected'] as num).toInt(),
    fees: json['fees'] == null ? null : (json['fees'] as num).toInt(),
    net: json['net'] == null ? null : (json['net'] as num).toInt(),
    reasons: [for (final one in json['reasons'] as List<dynamic>) OwnBusinessReportReason.fromJson(one as Map<String, dynamic>)],
    governorates: [for (final one in json['governorates'] as List<dynamic>) OwnBusinessReportGovernorate.fromJson(one as Map<String, dynamic>)],
    channels: [for (final one in json['channels'] as List<dynamic>) OwnBusinessReportChannel.fromJson(one as Map<String, dynamic>)],
    stores: [for (final one in json['stores'] as List<dynamic>) OwnBusinessReportStore.fromJson(one as Map<String, dynamic>)],
  );
  final int created;
  final int arrived;
  final int returned;
  final int running;
  final int cancelled;
  final int lost;
  final int? arrivedPerHundred;
  final int collected;
  final int? fees;
  final int? net;
  final List<OwnBusinessReportReason> reasons;
  final List<OwnBusinessReportGovernorate> governorates;
  final List<OwnBusinessReportChannel> channels;
  final List<OwnBusinessReportStore> stores;
}

enum AppNoticeOpensWhat {
  shipment('shipment'),
  needs('needs'),
  handover('handover'),
  pickups('pickups'),
  ticket('ticket'),
  payout('payout'),
  compensation('compensation'),
  arrivedToday('arrived_today'),
  reports('reports'),
  announcement('announcement'),
  unknown('');
  const AppNoticeOpensWhat(this.code);
  final String code;
  static AppNoticeOpensWhat of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

class AppNoticeOpens {
  const AppNoticeOpens({required this.what, required this.id});
  factory AppNoticeOpens.fromJson(Map<String, dynamic> json) => AppNoticeOpens(
    what: AppNoticeOpensWhat.of(json['what'] as String),
    id: json['id'] as String,
  );
  final AppNoticeOpensWhat what;
  final String id;
}

class AppNotice {
  const AppNotice({required this.id, required this.at, required this.title, required this.text, required this.isRead, required this.opens});
  factory AppNotice.fromJson(Map<String, dynamic> json) => AppNotice(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    title: json['title'] as String,
    text: json['text'] as String,
    isRead: json['isRead'] as bool,
    opens: AppNoticeOpens.fromJson(json['opens'] as Map<String, dynamic>),
  );
  final int id;
  final String at;
  final String title;
  final String text;
  final bool isRead;
  final AppNoticeOpens opens;
}

class NoticeList {
  const NoticeList({required this.items, required this.nextCursor, required this.unread});
  factory NoticeList.fromJson(Map<String, dynamic> json) => NoticeList(
    items: [for (final one in json['items'] as List<dynamic>) AppNotice.fromJson(one as Map<String, dynamic>)],
    nextCursor: json['nextCursor'] == null ? null : (json['nextCursor'] as num).toInt(),
    unread: (json['unread'] as num).toInt(),
  );
  final List<AppNotice> items;
  final int? nextCursor;
  final int unread;
}

class OwnGood {
  const OwnGood({required this.id, required this.name, required this.price, required this.isActive});
  factory OwnGood.fromJson(Map<String, dynamic> json) => OwnGood(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
    price: json['price'] == null ? null : (json['price'] as num).toInt(),
    isActive: json['isActive'] as bool,
  );
  final int id;
  final String name;
  final int? price;
  final bool isActive;
}

class OwnStore {
  const OwnStore({required this.id, required this.name, required this.address, required this.isActive, required this.branchName});
  factory OwnStore.fromJson(Map<String, dynamic> json) => OwnStore(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
    address: json['address'] == null ? null : json['address'] as String,
    isActive: json['isActive'] as bool,
    branchName: json['branchName'] as String,
  );
  final int id;
  final String name;
  final String? address;
  final bool isActive;
  final String branchName;
}

class OwnStoreAdded {
  const OwnStoreAdded({required this.stores, required this.keysToFix});
  factory OwnStoreAdded.fromJson(Map<String, dynamic> json) => OwnStoreAdded(
    stores: [for (final one in json['stores'] as List<dynamic>) OwnStore.fromJson(one as Map<String, dynamic>)],
    keysToFix: [for (final one in json['keysToFix'] as List<dynamic>) one as String],
  );
  final List<OwnStore> stores;
  final List<String> keysToFix;
}

class OwnQuote {
  const OwnQuote({required this.fee});
  factory OwnQuote.fromJson(Map<String, dynamic> json) => OwnQuote(
    fee: (json['fee'] as num).toInt(),
  );
  final int fee;
}

class MessageReading {
  const MessageReading({required this.name, required this.phone, required this.phone2, required this.governorate, required this.areaId, required this.landmark, required this.codAmount});
  factory MessageReading.fromJson(Map<String, dynamic> json) => MessageReading(
    name: json['name'] == null ? null : json['name'] as String,
    phone: json['phone'] == null ? null : json['phone'] as String,
    phone2: json['phone2'] == null ? null : json['phone2'] as String,
    governorate: json['governorate'] == null ? null : Governorate.of(json['governorate'] as String),
    areaId: json['areaId'] == null ? null : (json['areaId'] as num).toInt(),
    landmark: json['landmark'] == null ? null : json['landmark'] as String,
    codAmount: json['codAmount'] == null ? null : (json['codAmount'] as num).toInt(),
  );
  final String? name;
  final String? phone;
  final String? phone2;
  final Governorate? governorate;
  final int? areaId;
  final String? landmark;
  final int? codAmount;
}

class OwnPickupTime {
  const OwnPickupTime({required this.day, required this.part, required this.label});
  factory OwnPickupTime.fromJson(Map<String, dynamic> json) => OwnPickupTime(
    day: json['day'] as String,
    part: PickupPart.of(json['part'] as String),
    label: json['label'] as String,
  );
  final String day;
  final PickupPart part;
  final String label;
}

class OwnPickup {
  const OwnPickup({required this.id, required this.when, required this.courierName, required this.isOnWay, required this.isLate, required this.missed, required this.mayChange});
  factory OwnPickup.fromJson(Map<String, dynamic> json) => OwnPickup(
    id: (json['id'] as num).toInt(),
    when: json['when'] as String,
    courierName: json['courierName'] == null ? null : json['courierName'] as String,
    isOnWay: json['isOnWay'] as bool,
    isLate: json['isLate'] as bool,
    missed: json['missed'] == null ? null : json['missed'] as String,
    mayChange: json['mayChange'] as bool,
  );
  final int id;
  final String when;
  final String? courierName;
  final bool isOnWay;
  final bool isLate;
  final String? missed;
  final bool mayChange;
}

class OwnPickupPlace {
  const OwnPickupPlace({required this.storeId, required this.storeName, required this.ready, required this.unprinted, required this.heldBack, required this.times, required this.pickup});
  factory OwnPickupPlace.fromJson(Map<String, dynamic> json) => OwnPickupPlace(
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    ready: (json['ready'] as num).toInt(),
    unprinted: (json['unprinted'] as num).toInt(),
    heldBack: (json['heldBack'] as num).toInt(),
    times: [for (final one in json['times'] as List<dynamic>) OwnPickupTime.fromJson(one as Map<String, dynamic>)],
    pickup: json['pickup'] == null ? null : OwnPickup.fromJson(json['pickup'] as Map<String, dynamic>),
  );
  final int? storeId;
  final String? storeName;
  final int ready;
  final int unprinted;
  final int heldBack;
  final List<OwnPickupTime> times;
  final OwnPickup? pickup;
}

class OwnHandoverRow {
  const OwnHandoverRow({required this.id, required this.kind, required this.status, required this.storeName, required this.courierName, required this.count, required this.at, required this.confirmedByName, required this.byApp, required this.objectBy});
  factory OwnHandoverRow.fromJson(Map<String, dynamic> json) => OwnHandoverRow(
    id: (json['id'] as num).toInt(),
    kind: HandoverKind.of(json['kind'] as String),
    status: HandoverStatus.of(json['status'] as String),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    courierName: json['courierName'] == null ? null : json['courierName'] as String,
    count: (json['count'] as num).toInt(),
    at: json['at'] as String,
    confirmedByName: json['confirmedByName'] == null ? null : json['confirmedByName'] as String,
    byApp: json['byApp'] == null ? null : json['byApp'] as bool,
    objectBy: json['objectBy'] == null ? null : json['objectBy'] as String,
  );
  final int id;
  final HandoverKind kind;
  final HandoverStatus status;
  final String? storeName;
  final String? courierName;
  final int count;
  final String at;
  final String? confirmedByName;
  final bool? byApp;
  final String? objectBy;
}

class OwnPackingCheck {
  const OwnPackingCheck({required this.id, required this.number, required this.recipientName, required this.storeName, required this.courierName, required this.photoId});
  factory OwnPackingCheck.fromJson(Map<String, dynamic> json) => OwnPackingCheck(
    id: (json['id'] as num).toInt(),
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    courierName: json['courierName'] as String,
    photoId: json['photoId'] == null ? null : (json['photoId'] as num).toInt(),
  );
  final int id;
  final String number;
  final String? recipientName;
  final String? storeName;
  final String courierName;
  final int? photoId;
}

class OwnHandoverWork {
  const OwnHandoverWork({required this.places, required this.confirms, required this.packing, required this.toCheck, required this.returning});
  factory OwnHandoverWork.fromJson(Map<String, dynamic> json) => OwnHandoverWork(
    places: [for (final one in json['places'] as List<dynamic>) OwnPickupPlace.fromJson(one as Map<String, dynamic>)],
    confirms: [for (final one in json['confirms'] as List<dynamic>) OwnHandoverRow.fromJson(one as Map<String, dynamic>)],
    packing: [for (final one in json['packing'] as List<dynamic>) OwnPackingCheck.fromJson(one as Map<String, dynamic>)],
    toCheck: [for (final one in json['toCheck'] as List<dynamic>) OwnHandoverRow.fromJson(one as Map<String, dynamic>)],
    returning: (json['returning'] as num).toInt(),
  );
  final List<OwnPickupPlace> places;
  final List<OwnHandoverRow> confirms;
  final List<OwnPackingCheck> packing;
  final List<OwnHandoverRow> toCheck;
  final int returning;
}

class OwnParcel {
  const OwnParcel({required this.number, required this.recipientName, required this.areaName, required this.codes, required this.pieces});
  factory OwnParcel.fromJson(Map<String, dynamic> json) => OwnParcel(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    codes: [for (final one in json['codes'] as List<dynamic>) one as String],
    pieces: (json['pieces'] as num).toInt(),
  );
  final String number;
  final String? recipientName;
  final String? areaName;
  final List<String> codes;
  final int pieces;
}

class OwnHandoverItem {
  const OwnHandoverItem({required this.number, required this.recipientName, required this.areaName, required this.codes, required this.pieces, required this.codAmount, required this.flaw, required this.note});
  factory OwnHandoverItem.fromJson(Map<String, dynamic> json) => OwnHandoverItem(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    codes: [for (final one in json['codes'] as List<dynamic>) one as String],
    pieces: (json['pieces'] as num).toInt(),
    codAmount: (json['codAmount'] as num).toInt(),
    flaw: json['flaw'] == null ? null : ReturnFlaw.of(json['flaw'] as String),
    note: json['note'] == null ? null : json['note'] as String,
  );
  final String number;
  final String? recipientName;
  final String? areaName;
  final List<String> codes;
  final int pieces;
  final int codAmount;
  final ReturnFlaw? flaw;
  final String? note;
}

class OwnHandover {
  const OwnHandover({required this.id, required this.kind, required this.status, required this.storeName, required this.courierName, required this.count, required this.at, required this.confirmedByName, required this.byApp, required this.objectBy, required this.items, required this.left});
  factory OwnHandover.fromJson(Map<String, dynamic> json) => OwnHandover(
    id: (json['id'] as num).toInt(),
    kind: HandoverKind.of(json['kind'] as String),
    status: HandoverStatus.of(json['status'] as String),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    courierName: json['courierName'] == null ? null : json['courierName'] as String,
    count: (json['count'] as num).toInt(),
    at: json['at'] as String,
    confirmedByName: json['confirmedByName'] == null ? null : json['confirmedByName'] as String,
    byApp: json['byApp'] == null ? null : json['byApp'] as bool,
    objectBy: json['objectBy'] == null ? null : json['objectBy'] as String,
    items: [for (final one in json['items'] as List<dynamic>) OwnHandoverItem.fromJson(one as Map<String, dynamic>)],
    left: [for (final one in json['left'] as List<dynamic>) OwnHandoverItem.fromJson(one as Map<String, dynamic>)],
  );
  final int id;
  final HandoverKind kind;
  final HandoverStatus status;
  final String? storeName;
  final String? courierName;
  final int count;
  final String at;
  final String? confirmedByName;
  final bool? byApp;
  final String? objectBy;
  final List<OwnHandoverItem> items;
  final List<OwnHandoverItem> left;
}

class OwnPayout {
  const OwnPayout({required this.id, required this.status, required this.method, required this.amount, required this.lineCount, required this.cash, required this.fee, required this.at, required this.replyBy, required this.paidAt, required this.askedByName, required this.receiverName, required this.reason, required this.ownerBy, required this.mayCancel, required this.mayConfirm});
  factory OwnPayout.fromJson(Map<String, dynamic> json) => OwnPayout(
    id: (json['id'] as num).toInt(),
    status: PayoutStatus.of(json['status'] as String),
    method: PayoutMethod.of(json['method'] as String),
    amount: (json['amount'] as num).toInt(),
    lineCount: (json['lineCount'] as num).toInt(),
    cash: (json['cash'] as num).toInt(),
    fee: (json['fee'] as num).toInt(),
    at: json['at'] as String,
    replyBy: json['replyBy'] == null ? null : json['replyBy'] as String,
    paidAt: json['paidAt'] == null ? null : json['paidAt'] as String,
    askedByName: json['askedByName'] == null ? null : json['askedByName'] as String,
    receiverName: json['receiverName'] == null ? null : json['receiverName'] as String,
    reason: json['reason'] == null ? null : json['reason'] as String,
    ownerBy: json['ownerBy'] == null ? null : json['ownerBy'] as String,
    mayCancel: json['mayCancel'] as bool,
    mayConfirm: json['mayConfirm'] as bool,
  );
  final int id;
  final PayoutStatus status;
  final PayoutMethod method;
  final int amount;
  final int lineCount;
  final int cash;
  final int fee;
  final String at;
  final String? replyBy;
  final String? paidAt;
  final String? askedByName;
  final String? receiverName;
  final String? reason;
  final String? ownerBy;
  final bool mayCancel;
  final bool mayConfirm;
}

class PayoutDestinationWaiting {
  const PayoutDestinationWaiting({required this.method, required this.receivers});
  factory PayoutDestinationWaiting.fromJson(Map<String, dynamic> json) => PayoutDestinationWaiting(
    method: PayoutMethod.of(json['method'] as String),
    receivers: [for (final one in json['receivers'] as List<dynamic>) one as String],
  );
  final PayoutMethod method;
  final List<String> receivers;
}

class PayoutDestination {
  const PayoutDestination({required this.method, required this.receivers, required this.heldUntil, required this.waiting});
  factory PayoutDestination.fromJson(Map<String, dynamic> json) => PayoutDestination(
    method: PayoutMethod.of(json['method'] as String),
    receivers: [for (final one in json['receivers'] as List<dynamic>) one as String],
    heldUntil: json['heldUntil'] == null ? null : json['heldUntil'] as String,
    waiting: json['waiting'] == null ? null : PayoutDestinationWaiting.fromJson(json['waiting'] as Map<String, dynamic>),
  );
  final PayoutMethod method;
  final List<String> receivers;
  final String? heldUntil;
  final PayoutDestinationWaiting? waiting;
}

class OwnMoneyEarly {
  const OwnMoneyEarly({required this.ceiling, required this.used, required this.isPaused});
  factory OwnMoneyEarly.fromJson(Map<String, dynamic> json) => OwnMoneyEarly(
    ceiling: (json['ceiling'] as num).toInt(),
    used: (json['used'] as num).toInt(),
    isPaused: json['isPaused'] as bool,
  );
  final int ceiling;
  final int used;
  final bool isPaused;
}

class OwnMoney {
  const OwnMoney({required this.available, required this.waiting, required this.held, required this.reserved, required this.owes, required this.due, required this.expected, required this.branchName, required this.minimum, required this.replyBy, required this.open, required this.destination, required this.early, required this.payeeName});
  factory OwnMoney.fromJson(Map<String, dynamic> json) => OwnMoney(
    available: (json['available'] as num).toInt(),
    waiting: (json['waiting'] as num).toInt(),
    held: (json['held'] as num).toInt(),
    reserved: (json['reserved'] as num).toInt(),
    owes: (json['owes'] as num).toInt(),
    due: (json['due'] as num).toInt(),
    expected: (json['expected'] as num).toInt(),
    branchName: json['branchName'] as String,
    minimum: (json['minimum'] as num).toInt(),
    replyBy: json['replyBy'] as String,
    open: json['open'] == null ? null : OwnPayout.fromJson(json['open'] as Map<String, dynamic>),
    destination: PayoutDestination.fromJson(json['destination'] as Map<String, dynamic>),
    early: json['early'] == null ? null : OwnMoneyEarly.fromJson(json['early'] as Map<String, dynamic>),
    payeeName: json['payeeName'] == null ? null : json['payeeName'] as String,
  );
  final int available;
  final int waiting;
  final int held;
  final int reserved;
  final int owes;
  final int due;
  final int expected;
  final String branchName;
  final int minimum;
  final String replyBy;
  final OwnPayout? open;
  final PayoutDestination destination;
  final OwnMoneyEarly? early;
  final String? payeeName;
}

class OwnDue {
  const OwnDue({required this.id, required this.at, required this.kind, required this.number, required this.note, required this.merchantId, required this.merchantName, required this.recipientName, required this.cash, required this.fee, required this.amount, required this.place});
  factory OwnDue.fromJson(Map<String, dynamic> json) => OwnDue(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    kind: DueKind.of(json['kind'] as String),
    number: json['number'] as String,
    note: json['note'] == null ? null : json['note'] as String,
    merchantId: (json['merchantId'] as num).toInt(),
    merchantName: json['merchantName'] == null ? null : json['merchantName'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    cash: (json['cash'] as num).toInt(),
    fee: (json['fee'] as num).toInt(),
    amount: (json['amount'] as num).toInt(),
    place: DuePlace.of(json['place'] as String),
  );
  final int id;
  final String at;
  final DueKind kind;
  final String number;
  final String? note;
  final int merchantId;
  final String? merchantName;
  final String? recipientName;
  final int cash;
  final int fee;
  final int amount;
  final DuePlace place;
}

class OwnObjection {
  const OwnObjection({required this.id, required this.dueId, required this.label, required this.written, required this.said, required this.accepted});
  factory OwnObjection.fromJson(Map<String, dynamic> json) => OwnObjection(
    id: (json['id'] as num).toInt(),
    dueId: json['dueId'] == null ? null : (json['dueId'] as num).toInt(),
    label: json['label'] as String,
    written: json['written'] == null ? null : (json['written'] as num).toInt(),
    said: (json['said'] as num).toInt(),
    accepted: json['accepted'] == null ? null : (json['accepted'] as num).toInt(),
  );
  final int id;
  final int? dueId;
  final String label;
  final int? written;
  final int said;
  final int? accepted;
}

class OwnOpening {
  const OwnOpening({required this.openedAt, required this.branchName, required this.balance, required this.correctedBy, required this.lineCount, required this.shipmentCount, required this.isConfirmed, required this.answer, required this.answeredByName, required this.objectUntil, required this.objections});
  factory OwnOpening.fromJson(Map<String, dynamic> json) => OwnOpening(
    openedAt: json['openedAt'] as String,
    branchName: json['branchName'] as String,
    balance: (json['balance'] as num).toInt(),
    correctedBy: (json['correctedBy'] as num).toInt(),
    lineCount: (json['lineCount'] as num).toInt(),
    shipmentCount: (json['shipmentCount'] as num).toInt(),
    isConfirmed: json['isConfirmed'] as bool,
    answer: json['answer'] == null ? null : OpeningAnswer.of(json['answer'] as String),
    answeredByName: json['answeredByName'] == null ? null : json['answeredByName'] as String,
    objectUntil: json['objectUntil'] as String,
    objections: [for (final one in json['objections'] as List<dynamic>) OwnObjection.fromJson(one as Map<String, dynamic>)],
  );
  final String openedAt;
  final String branchName;
  final int balance;
  final int correctedBy;
  final int lineCount;
  final int shipmentCount;
  final bool isConfirmed;
  final OpeningAnswer? answer;
  final String? answeredByName;
  final String objectUntil;
  final List<OwnObjection> objections;
}

class OwnOpeningRequestShipment {
  const OwnOpeningRequestShipment({required this.oldNumber, required this.cash, required this.wasPaid});
  factory OwnOpeningRequestShipment.fromJson(Map<String, dynamic> json) => OwnOpeningRequestShipment(
    oldNumber: json['oldNumber'] as String,
    cash: (json['cash'] as num).toInt(),
    wasPaid: json['wasPaid'] as bool,
  );
  final String oldNumber;
  final int cash;
  final bool wasPaid;
}

class OwnOpeningRequest {
  const OwnOpeningRequest({required this.id, required this.amount, required this.reason, required this.shipment});
  factory OwnOpeningRequest.fromJson(Map<String, dynamic> json) => OwnOpeningRequest(
    id: (json['id'] as num).toInt(),
    amount: json['amount'] == null ? null : (json['amount'] as num).toInt(),
    reason: json['reason'] as String,
    shipment: json['shipment'] == null ? null : OwnOpeningRequestShipment.fromJson(json['shipment'] as Map<String, dynamic>),
  );
  final int id;
  final int? amount;
  final String reason;
  final OwnOpeningRequestShipment? shipment;
}

class OwnOpeningPage {
  const OwnOpeningPage({required this.statement, required this.requests});
  factory OwnOpeningPage.fromJson(Map<String, dynamic> json) => OwnOpeningPage(
    statement: json['statement'] == null ? null : OwnOpening.fromJson(json['statement'] as Map<String, dynamic>),
    requests: [for (final one in json['requests'] as List<dynamic>) OwnOpeningRequest.fromJson(one as Map<String, dynamic>)],
  );
  final OwnOpening? statement;
  final List<OwnOpeningRequest> requests;
}

class PayoutOffer {
  const PayoutOffer({required this.amount, required this.lineCount, required this.smallest});
  factory PayoutOffer.fromJson(Map<String, dynamic> json) => PayoutOffer(
    amount: (json['amount'] as num).toInt(),
    lineCount: (json['lineCount'] as num).toInt(),
    smallest: (json['smallest'] as num).toInt(),
  );
  final int amount;
  final int lineCount;
  final int smallest;
}

class OwnHelp {
  const OwnHelp({required this.branchName, required this.branchPhone, required this.opensAt, required this.closesAt, required this.decisions});
  factory OwnHelp.fromJson(Map<String, dynamic> json) => OwnHelp(
    branchName: json['branchName'] as String,
    branchPhone: json['branchPhone'] == null ? null : json['branchPhone'] as String,
    opensAt: (json['opensAt'] as num).toInt(),
    closesAt: (json['closesAt'] as num).toInt(),
    decisions: [for (final one in json['decisions'] as List<dynamic>) OwnCompensation.fromJson(one as Map<String, dynamic>)],
  );
  final String branchName;
  final String? branchPhone;
  final int opensAt;
  final int closesAt;
  final List<OwnCompensation> decisions;
}

class Photo {
  const Photo({required this.id, required this.takenAt, required this.sentAt});
  factory Photo.fromJson(Map<String, dynamic> json) => Photo(
    id: (json['id'] as num).toInt(),
    takenAt: json['takenAt'] == null ? null : json['takenAt'] as String,
    sentAt: json['sentAt'] as String,
  );
  final int id;
  final String? takenAt;
  final String sentAt;
}

class OwnTicketRow {
  const OwnTicketRow({required this.id, required this.title, required this.status, required this.number, required this.recipientName, required this.payoutId, required this.openedAt, required this.byName});
  factory OwnTicketRow.fromJson(Map<String, dynamic> json) => OwnTicketRow(
    id: (json['id'] as num).toInt(),
    title: json['title'] as String,
    status: TicketStatus.of(json['status'] as String),
    number: json['number'] == null ? null : json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    payoutId: json['payoutId'] == null ? null : (json['payoutId'] as num).toInt(),
    openedAt: json['openedAt'] as String,
    byName: json['byName'] == null ? null : json['byName'] as String,
  );
  final int id;
  final String title;
  final TicketStatus status;
  final String? number;
  final String? recipientName;
  final int? payoutId;
  final String openedAt;
  final String? byName;
}

class OwnTicketLine {
  const OwnTicketLine({required this.id, required this.at, required this.kind, required this.byName, required this.note});
  factory OwnTicketLine.fromJson(Map<String, dynamic> json) => OwnTicketLine(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    kind: OwnTicketLineKind.of(json['kind'] as String),
    byName: json['byName'] == null ? null : json['byName'] as String,
    note: json['note'] == null ? null : json['note'] as String,
  );
  final int id;
  final String at;
  final OwnTicketLineKind kind;
  final String? byName;
  final String? note;
}

class OwnTicket {
  const OwnTicket({required this.id, required this.title, required this.status, required this.number, required this.recipientName, required this.payoutId, required this.openedAt, required this.byName, required this.replyBy, required this.isLate, required this.isReplied, required this.rating, required this.lines, required this.photos, required this.steps});
  factory OwnTicket.fromJson(Map<String, dynamic> json) => OwnTicket(
    id: (json['id'] as num).toInt(),
    title: json['title'] as String,
    status: TicketStatus.of(json['status'] as String),
    number: json['number'] == null ? null : json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    payoutId: json['payoutId'] == null ? null : (json['payoutId'] as num).toInt(),
    openedAt: json['openedAt'] as String,
    byName: json['byName'] == null ? null : json['byName'] as String,
    replyBy: json['replyBy'] == null ? null : json['replyBy'] as String,
    isLate: json['isLate'] as bool,
    isReplied: json['isReplied'] as bool,
    rating: json['rating'] == null ? null : TicketRating.of(json['rating'] as String),
    lines: [for (final one in json['lines'] as List<dynamic>) OwnTicketLine.fromJson(one as Map<String, dynamic>)],
    photos: [for (final one in json['photos'] as List<dynamic>) Photo.fromJson(one as Map<String, dynamic>)],
    steps: [for (final one in json['steps'] as List<dynamic>) OwnTicketStep.of(one as String)],
  );
  final int id;
  final String title;
  final TicketStatus status;
  final String? number;
  final String? recipientName;
  final int? payoutId;
  final String openedAt;
  final String? byName;
  final String? replyBy;
  final bool isLate;
  final bool isReplied;
  final TicketRating? rating;
  final List<OwnTicketLine> lines;
  final List<Photo> photos;
  final List<OwnTicketStep> steps;
}

class OwnProblemSent {
  const OwnProblemSent({required this.isNew, required this.ticket});
  factory OwnProblemSent.fromJson(Map<String, dynamic> json) => OwnProblemSent(
    isNew: json['isNew'] as bool,
    ticket: OwnTicket.fromJson(json['ticket'] as Map<String, dynamic>),
  );
  final bool isNew;
  final OwnTicket ticket;
}

class OwnCompensation {
  const OwnCompensation({required this.id, required this.state, required this.reason, required this.basis, required this.amount, required this.paidAmount, required this.number, required this.recipientName, required this.why, required this.decidedAt, required this.answerBy, required this.objectBy, required this.waitsForName, required this.answers});
  factory OwnCompensation.fromJson(Map<String, dynamic> json) => OwnCompensation(
    id: (json['id'] as num).toInt(),
    state: OwnCompensationState.of(json['state'] as String),
    reason: CompensationReason.of(json['reason'] as String),
    basis: CompensationBasis.of(json['basis'] as String),
    amount: json['amount'] == null ? null : (json['amount'] as num).toInt(),
    paidAmount: json['paidAmount'] == null ? null : (json['paidAmount'] as num).toInt(),
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    why: json['why'] == null ? null : json['why'] as String,
    decidedAt: json['decidedAt'] == null ? null : json['decidedAt'] as String,
    answerBy: json['answerBy'] == null ? null : json['answerBy'] as String,
    objectBy: json['objectBy'] == null ? null : json['objectBy'] as String,
    waitsForName: json['waitsForName'] == null ? null : json['waitsForName'] as String,
    answers: [for (final one in json['answers'] as List<dynamic>) OwnCompensationAnswer.of(one as String)],
  );
  final int id;
  final OwnCompensationState state;
  final CompensationReason reason;
  final CompensationBasis basis;
  final int? amount;
  final int? paidAmount;
  final String number;
  final String? recipientName;
  final String? why;
  final String? decidedAt;
  final String? answerBy;
  final String? objectBy;
  final String? waitsForName;
  final List<OwnCompensationAnswer> answers;
}

class CustomerLookupSuggestion {
  const CustomerLookupSuggestion({required this.governorate, required this.areaName, required this.wasDelivered});
  factory CustomerLookupSuggestion.fromJson(Map<String, dynamic> json) => CustomerLookupSuggestion(
    governorate: Governorate.of(json['governorate'] as String),
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    wasDelivered: json['wasDelivered'] as bool,
  );
  final Governorate governorate;
  final String? areaName;
  final bool wasDelivered;
}

class CustomerLookupScore {
  const CustomerLookupScore({required this.received, required this.refused, required this.unreached, required this.grade, required this.level});
  factory CustomerLookupScore.fromJson(Map<String, dynamic> json) => CustomerLookupScore(
    received: (json['received'] as num).toInt(),
    refused: (json['refused'] as num).toInt(),
    unreached: (json['unreached'] as num).toInt(),
    grade: json['grade'] == null ? null : (json['grade'] as num).toInt(),
    level: ScoreLevel.of(json['level'] as String),
  );
  final int received;
  final int refused;
  final int unreached;
  final int? grade;
  final ScoreLevel level;
}

class CustomerLookup {
  const CustomerLookup({required this.id, required this.outcome, required this.suggestion, required this.score});
  factory CustomerLookup.fromJson(Map<String, dynamic> json) => CustomerLookup(
    id: json['id'] == null ? null : json['id'] as String,
    outcome: LookupOutcome.of(json['outcome'] as String),
    suggestion: json['suggestion'] == null ? null : CustomerLookupSuggestion.fromJson(json['suggestion'] as Map<String, dynamic>),
    score: json['score'] == null ? null : CustomerLookupScore.fromJson(json['score'] as Map<String, dynamic>),
  );
  final String? id;
  final LookupOutcome outcome;
  final CustomerLookupSuggestion? suggestion;
  final CustomerLookupScore? score;
}

class CustomerAddress {
  const CustomerAddress({required this.name, required this.phone2, required this.governorate, required this.areaId, required this.address, required this.wasDelivered});
  factory CustomerAddress.fromJson(Map<String, dynamic> json) => CustomerAddress(
    name: json['name'] == null ? null : json['name'] as String,
    phone2: json['phone2'] == null ? null : json['phone2'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaId: json['areaId'] == null ? null : (json['areaId'] as num).toInt(),
    address: json['address'] as String,
    wasDelivered: json['wasDelivered'] as bool,
  );
  final String? name;
  final String? phone2;
  final Governorate governorate;
  final int? areaId;
  final String address;
  final bool wasDelivered;
}

class RecentCustomer {
  const RecentCustomer({required this.name, required this.phone2, required this.governorate, required this.areaId, required this.address, required this.wasDelivered, required this.phone});
  factory RecentCustomer.fromJson(Map<String, dynamic> json) => RecentCustomer(
    name: json['name'] == null ? null : json['name'] as String,
    phone2: json['phone2'] == null ? null : json['phone2'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaId: json['areaId'] == null ? null : (json['areaId'] as num).toInt(),
    address: json['address'] as String,
    wasDelivered: json['wasDelivered'] as bool,
    phone: json['phone'] as String,
  );
  final String? name;
  final String? phone2;
  final Governorate governorate;
  final int? areaId;
  final String address;
  final bool wasDelivered;
  final String phone;
}

enum StaffMeUserScope {
  company('company'),
  region('region'),
  branch('branch'),
  unknown('');
  const StaffMeUserScope(this.code);
  final String code;
  static StaffMeUserScope of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);
}

class StaffMeUser {
  const StaffMeUser({required this.id, required this.fullName, required this.phone, required this.role, required this.roleLabel, required this.requiresMfa, required this.scope, required this.regionId, required this.regionName, required this.branchId, required this.branchName, required this.mfaEnabled, required this.permissions, required this.isMoving});
  factory StaffMeUser.fromJson(Map<String, dynamic> json) => StaffMeUser(
    id: json['id'] as String,
    fullName: json['fullName'] as String,
    phone: json['phone'] as String,
    role: json['role'] as String,
    roleLabel: json['roleLabel'] as String,
    requiresMfa: json['requiresMfa'] as bool,
    scope: StaffMeUserScope.of(json['scope'] as String),
    regionId: json['regionId'] == null ? null : (json['regionId'] as num).toInt(),
    regionName: json['regionName'] == null ? null : json['regionName'] as String,
    branchId: json['branchId'] == null ? null : (json['branchId'] as num).toInt(),
    branchName: json['branchName'] == null ? null : json['branchName'] as String,
    mfaEnabled: json['mfaEnabled'] as bool,
    permissions: [for (final one in json['permissions'] as List<dynamic>) Permission.of(one as String)],
    isMoving: json['isMoving'] as bool,
  );
  final String id;
  final String fullName;
  final String phone;
  final String role;
  final String roleLabel;
  final bool requiresMfa;
  final StaffMeUserScope scope;
  final int? regionId;
  final String? regionName;
  final int? branchId;
  final String? branchName;
  final bool mfaEnabled;
  final List<Permission> permissions;
  final bool isMoving;
}

class StaffMeCover {
  const StaffMeCover({required this.id, required this.endsOn});
  factory StaffMeCover.fromJson(Map<String, dynamic> json) => StaffMeCover(
    id: (json['id'] as num).toInt(),
    endsOn: json['endsOn'] as String,
  );
  final int id;
  final String endsOn;
}

class StaffMe {
  const StaffMe({required this.stage, required this.user, required this.cover, required this.hasCovers});
  factory StaffMe.fromJson(Map<String, dynamic> json) => StaffMe(
    stage: SignInStage.of(json['stage'] as String),
    user: StaffMeUser.fromJson(json['user'] as Map<String, dynamic>),
    cover: json['cover'] == null ? null : StaffMeCover.fromJson(json['cover'] as Map<String, dynamic>),
    hasCovers: json['hasCovers'] as bool,
  );
  final SignInStage stage;
  final StaffMeUser user;
  final StaffMeCover? cover;
  final bool hasCovers;
}

class CourierDayOffer {
  const CourierDayOffer({required this.fresh, required this.kept, required this.amount});
  factory CourierDayOffer.fromJson(Map<String, dynamic> json) => CourierDayOffer(
    fresh: (json['fresh'] as num).toInt(),
    kept: (json['kept'] as num).toInt(),
    amount: (json['amount'] as num).toInt(),
  );
  final int fresh;
  final int kept;
  final int amount;
}

class CourierDay {
  const CourierDay({required this.at, required this.courierId, required this.approvalKey, required this.courierName, required this.branchName, required this.branchPhone, required this.emergencyPhone, required this.day, required this.state, required this.offer, required this.delivered, required this.cash, required this.cashForMain, required this.commission, required this.maxVisits, required this.highValueFrom, required this.stops, required this.missing, required this.cashClosing, required this.errands, required this.reports});
  factory CourierDay.fromJson(Map<String, dynamic> json) => CourierDay(
    at: json['at'] as String,
    courierId: json['courierId'] as String,
    approvalKey: json['approvalKey'] as String,
    courierName: json['courierName'] as String,
    branchName: json['branchName'] as String,
    branchPhone: json['branchPhone'] == null ? null : json['branchPhone'] as String,
    emergencyPhone: json['emergencyPhone'] as String,
    day: json['day'] as String,
    state: DayState.of(json['state'] as String),
    offer: CourierDayOffer.fromJson(json['offer'] as Map<String, dynamic>),
    delivered: (json['delivered'] as num).toInt(),
    cash: (json['cash'] as num).toInt(),
    cashForMain: json['cashForMain'] == null ? null : (json['cashForMain'] as num).toInt(),
    commission: (json['commission'] as num).toInt(),
    maxVisits: (json['maxVisits'] as num).toInt(),
    highValueFrom: json['highValueFrom'] == null ? null : (json['highValueFrom'] as num).toInt(),
    stops: [for (final one in json['stops'] as List<dynamic>) CourierStop.fromJson(one as Map<String, dynamic>)],
    missing: [for (final one in json['missing'] as List<dynamic>) NamedStop.fromJson(one as Map<String, dynamic>)],
    cashClosing: json['cashClosing'] == null ? null : OwnCashClosing.fromJson(json['cashClosing'] as Map<String, dynamic>),
    errands: CourierErrands.fromJson(json['errands'] as Map<String, dynamic>),
    reports: [for (final one in json['reports'] as List<dynamic>) OwnReport.fromJson(one as Map<String, dynamic>)],
  );
  final String at;
  final String courierId;
  final String approvalKey;
  final String courierName;
  final String branchName;
  final String? branchPhone;
  final String emergencyPhone;
  final String day;
  final DayState state;
  final CourierDayOffer offer;
  final int delivered;
  final int cash;
  final int? cashForMain;
  final int commission;
  final int maxVisits;
  final int? highValueFrom;
  final List<CourierStop> stops;
  final List<NamedStop> missing;
  final OwnCashClosing? cashClosing;
  final CourierErrands errands;
  final List<OwnReport> reports;
}

class CourierStopCustomerPlace {
  const CourierStopCustomerPlace({required this.lat, required this.lng, required this.accuracy});
  factory CourierStopCustomerPlace.fromJson(Map<String, dynamic> json) => CourierStopCustomerPlace(
    lat: (json['lat'] as num).toDouble(),
    lng: (json['lng'] as num).toDouble(),
    accuracy: (json['accuracy'] as num).toInt(),
  );
  final double lat;
  final double lng;
  final int accuracy;
}

class CourierStopParcel {
  const CourierStopParcel({required this.order, required this.no, required this.of});
  factory CourierStopParcel.fromJson(Map<String, dynamic> json) => CourierStopParcel(
    order: json['order'] as String,
    no: (json['no'] as num).toInt(),
    of: (json['of'] as num).toInt(),
  );
  final String order;
  final int no;
  final int of;
}

class CourierStopAskedAmount {
  const CourierStopAskedAmount({required this.kind, required this.amount, required this.status, required this.dueAt});
  factory CourierStopAskedAmount.fromJson(Map<String, dynamic> json) => CourierStopAskedAmount(
    kind: AmountKind.of(json['kind'] as String),
    amount: (json['amount'] as num).toInt(),
    status: AmountStatus.of(json['status'] as String),
    dueAt: json['dueAt'] == null ? null : json['dueAt'] as String,
  );
  final AmountKind kind;
  final int amount;
  final AmountStatus status;
  final String? dueAt;
}

class CourierStop {
  const CourierStop({required this.number, required this.otherNumbers, required this.state, required this.merchantName, required this.storeName, required this.recipientName, required this.phone, required this.phone2, required this.governorate, required this.areaName, required this.address, required this.customerPlace, required this.trackingUrl, required this.notes, required this.description, required this.pieces, required this.parcel, required this.allowOpen, required this.handling, required this.codAmount, required this.feeIfRefused, required this.value, required this.proof, required this.visit, required this.isFromBefore, required this.dayNumber, required this.failureReason, required this.reasonText, required this.postponedTo, required this.postponeUntil, required this.returnReason, required this.needs, required this.isShown, required this.changes, required this.back, required this.askedAmount});
  factory CourierStop.fromJson(Map<String, dynamic> json) => CourierStop(
    number: json['number'] as String,
    otherNumbers: [for (final one in json['otherNumbers'] as List<dynamic>) one as String],
    state: StopState.of(json['state'] as String),
    merchantName: json['merchantName'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    phone: json['phone'] as String,
    phone2: json['phone2'] == null ? null : json['phone2'] as String,
    governorate: Governorate.of(json['governorate'] as String),
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    address: json['address'] as String,
    customerPlace: json['customerPlace'] == null ? null : CourierStopCustomerPlace.fromJson(json['customerPlace'] as Map<String, dynamic>),
    trackingUrl: json['trackingUrl'] as String,
    notes: json['notes'] == null ? null : json['notes'] as String,
    description: json['description'] == null ? null : json['description'] as String,
    pieces: (json['pieces'] as num).toInt(),
    parcel: json['parcel'] == null ? null : CourierStopParcel.fromJson(json['parcel'] as Map<String, dynamic>),
    allowOpen: json['allowOpen'] as bool,
    handling: json['handling'] == null ? null : json['handling'] as String,
    codAmount: (json['codAmount'] as num).toInt(),
    feeIfRefused: json['feeIfRefused'] == null ? null : (json['feeIfRefused'] as num).toInt(),
    value: (json['value'] as num).toInt(),
    proof: StopProof.fromJson(json['proof'] as Map<String, dynamic>),
    visit: (json['visit'] as num).toInt(),
    isFromBefore: json['isFromBefore'] as bool,
    dayNumber: (json['dayNumber'] as num).toInt(),
    failureReason: json['failureReason'] == null ? null : FailureReason.of(json['failureReason'] as String),
    reasonText: json['reasonText'] == null ? null : json['reasonText'] as String,
    postponedTo: json['postponedTo'] == null ? null : json['postponedTo'] as String,
    postponeUntil: json['postponeUntil'] == null ? null : json['postponeUntil'] as String,
    returnReason: json['returnReason'] == null ? null : ReturnReason.of(json['returnReason'] as String),
    needs: json['needs'] == null ? null : ClosingNeed.of(json['needs'] as String),
    isShown: json['isShown'] as bool,
    changes: [for (final one in json['changes'] as List<dynamic>) StopChange.fromJson(one as Map<String, dynamic>)],
    back: json['back'] == null ? null : json['back'] as String,
    askedAmount: json['askedAmount'] == null ? null : CourierStopAskedAmount.fromJson(json['askedAmount'] as Map<String, dynamic>),
  );
  final String number;
  final List<String> otherNumbers;
  final StopState state;
  final String merchantName;
  final String? storeName;
  final String? recipientName;
  final String phone;
  final String? phone2;
  final Governorate governorate;
  final String? areaName;
  final String address;
  final CourierStopCustomerPlace? customerPlace;
  final String trackingUrl;
  final String? notes;
  final String? description;
  final int pieces;
  final CourierStopParcel? parcel;
  final bool allowOpen;
  final String? handling;
  final int codAmount;
  final int? feeIfRefused;
  final int value;
  final StopProof proof;
  final int visit;
  final bool isFromBefore;
  final int dayNumber;
  final FailureReason? failureReason;
  final String? reasonText;
  final String? postponedTo;
  final String? postponeUntil;
  final ReturnReason? returnReason;
  final ClosingNeed? needs;
  final bool isShown;
  final List<StopChange> changes;
  final String? back;
  final CourierStopAskedAmount? askedAmount;
}

class NamedStop {
  const NamedStop({required this.number, required this.recipientName});
  factory NamedStop.fromJson(Map<String, dynamic> json) => NamedStop(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
  );
  final String number;
  final String? recipientName;
}

class WithColleague {
  const WithColleague({required this.number, required this.recipientName, required this.areaName, required this.holderName});
  factory WithColleague.fromJson(Map<String, dynamic> json) => WithColleague(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    holderName: json['holderName'] == null ? null : json['holderName'] as String,
  );
  final String number;
  final String? recipientName;
  final String? areaName;
  final String? holderName;
}

class CourierTeamMain {
  const CourierTeamMain({required this.courierName, required this.phone});
  factory CourierTeamMain.fromJson(Map<String, dynamic> json) => CourierTeamMain(
    courierName: json['courierName'] as String,
    phone: json['phone'] as String,
  );
  final String courierName;
  final String phone;
}

class CourierTeam {
  const CourierTeam({required this.main, required this.members});
  factory CourierTeam.fromJson(Map<String, dynamic> json) => CourierTeam(
    main: json['main'] == null ? null : CourierTeamMain.fromJson(json['main'] as Map<String, dynamic>),
    members: [for (final one in json['members'] as List<dynamic>) CourierTeamMember.fromJson(one as Map<String, dynamic>)],
  );
  final CourierTeamMain? main;
  final List<CourierTeamMember> members;
}

class CourierTeamMember {
  const CourierTeamMember({required this.courierId, required this.courierName, required this.phone, required this.state, required this.held, required this.delivered, required this.cash});
  factory CourierTeamMember.fromJson(Map<String, dynamic> json) => CourierTeamMember(
    courierId: json['courierId'] as String,
    courierName: json['courierName'] as String,
    phone: json['phone'] as String,
    state: DayState.of(json['state'] as String),
    held: (json['held'] as num).toInt(),
    delivered: (json['delivered'] as num).toInt(),
    cash: (json['cash'] as num).toInt(),
  );
  final String courierId;
  final String courierName;
  final String phone;
  final DayState state;
  final int held;
  final int delivered;
  final int cash;
}

class GivenToTeam {
  const GivenToTeam({required this.moved});
  factory GivenToTeam.fromJson(Map<String, dynamic> json) => GivenToTeam(
    moved: (json['moved'] as num).toInt(),
  );
  final int moved;
}

class Manifest {
  const Manifest({required this.id, required this.branchId, required this.branchName, required this.courierId, required this.courierName, required this.day, required this.openedAt, required this.leftAt, required this.count, required this.delivered, required this.returned, required this.gone, required this.left});
  factory Manifest.fromJson(Map<String, dynamic> json) => Manifest(
    id: (json['id'] as num).toInt(),
    branchId: (json['branchId'] as num).toInt(),
    branchName: json['branchName'] as String,
    courierId: json['courierId'] as String,
    courierName: json['courierName'] as String,
    day: json['day'] as String,
    openedAt: json['openedAt'] as String,
    leftAt: json['leftAt'] == null ? null : json['leftAt'] as String,
    count: (json['count'] as num).toInt(),
    delivered: (json['delivered'] as num).toInt(),
    returned: (json['returned'] as num).toInt(),
    gone: (json['gone'] as num).toInt(),
    left: (json['left'] as num).toInt(),
  );
  final int id;
  final int branchId;
  final String branchName;
  final String courierId;
  final String courierName;
  final String day;
  final String openedAt;
  final String? leftAt;
  final int count;
  final int delivered;
  final int returned;
  final int gone;
  final int left;
}

class OwnManifestFileItem {
  const OwnManifestFileItem({required this.number, required this.recipientName, required this.areaName, required this.ending, required this.endedAt, required this.codAmount});
  factory OwnManifestFileItem.fromJson(Map<String, dynamic> json) => OwnManifestFileItem(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    ending: json['ending'] == null ? null : ManifestEnding.of(json['ending'] as String),
    endedAt: json['endedAt'] == null ? null : json['endedAt'] as String,
    codAmount: (json['codAmount'] as num).toInt(),
  );
  final String number;
  final String? recipientName;
  final String? areaName;
  final ManifestEnding? ending;
  final String? endedAt;
  final int codAmount;
}

class OwnManifestFile {
  const OwnManifestFile({required this.id, required this.branchId, required this.branchName, required this.courierId, required this.courierName, required this.day, required this.openedAt, required this.leftAt, required this.count, required this.delivered, required this.returned, required this.gone, required this.left, required this.items});
  factory OwnManifestFile.fromJson(Map<String, dynamic> json) => OwnManifestFile(
    id: (json['id'] as num).toInt(),
    branchId: (json['branchId'] as num).toInt(),
    branchName: json['branchName'] as String,
    courierId: json['courierId'] as String,
    courierName: json['courierName'] as String,
    day: json['day'] as String,
    openedAt: json['openedAt'] as String,
    leftAt: json['leftAt'] == null ? null : json['leftAt'] as String,
    count: (json['count'] as num).toInt(),
    delivered: (json['delivered'] as num).toInt(),
    returned: (json['returned'] as num).toInt(),
    gone: (json['gone'] as num).toInt(),
    left: (json['left'] as num).toInt(),
    items: [for (final one in json['items'] as List<dynamic>) OwnManifestFileItem.fromJson(one as Map<String, dynamic>)],
  );
  final int id;
  final int branchId;
  final String branchName;
  final String courierId;
  final String courierName;
  final String day;
  final String openedAt;
  final String? leftAt;
  final int count;
  final int delivered;
  final int returned;
  final int gone;
  final int left;
  final List<OwnManifestFileItem> items;
}

class OwnCashClosing {
  const OwnCashClosing({required this.id, required this.cashierName, required this.shipments, required this.owed, required this.commission, required this.expected, required this.counted, required this.difference, required this.answer, required this.canAnswer, required this.closedAt});
  factory OwnCashClosing.fromJson(Map<String, dynamic> json) => OwnCashClosing(
    id: (json['id'] as num).toInt(),
    cashierName: json['cashierName'] as String,
    shipments: (json['shipments'] as num).toInt(),
    owed: (json['owed'] as num).toInt(),
    commission: (json['commission'] as num).toInt(),
    expected: (json['expected'] as num).toInt(),
    counted: (json['counted'] as num).toInt(),
    difference: (json['difference'] as num).toInt(),
    answer: json['answer'] == null ? null : ClosingAnswer.of(json['answer'] as String),
    canAnswer: json['canAnswer'] as bool,
    closedAt: json['closedAt'] == null ? null : json['closedAt'] as String,
  );
  final int id;
  final String cashierName;
  final int shipments;
  final int owed;
  final int commission;
  final int expected;
  final int counted;
  final int difference;
  final ClosingAnswer? answer;
  final bool canAnswer;
  final String? closedAt;
}

class CourierPickup {
  const CourierPickup({required this.id, required this.merchantId, required this.storeId, required this.merchantName, required this.storeName, required this.phone, required this.address, required this.when, required this.isLate, required this.isOnWay, required this.count, required this.note});
  factory CourierPickup.fromJson(Map<String, dynamic> json) => CourierPickup(
    id: (json['id'] as num).toInt(),
    merchantId: (json['merchantId'] as num).toInt(),
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    phone: json['phone'] as String,
    address: json['address'] == null ? null : json['address'] as String,
    when: json['when'] as String,
    isLate: json['isLate'] as bool,
    isOnWay: json['isOnWay'] as bool,
    count: (json['count'] as num).toInt(),
    note: json['note'] == null ? null : json['note'] as String,
  );
  final int id;
  final int merchantId;
  final int? storeId;
  final String merchantName;
  final String? storeName;
  final String phone;
  final String? address;
  final String when;
  final bool isLate;
  final bool isOnWay;
  final int count;
  final String? note;
}

class CourierCount {
  const CourierCount({required this.id, required this.kind, required this.status, required this.merchantName, required this.storeName, required this.phone, required this.address, required this.count});
  factory CourierCount.fromJson(Map<String, dynamic> json) => CourierCount(
    id: (json['id'] as num).toInt(),
    kind: HandoverKind.of(json['kind'] as String),
    status: HandoverStatus.of(json['status'] as String),
    merchantName: json['merchantName'] as String,
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    phone: json['phone'] as String,
    address: json['address'] == null ? null : json['address'] as String,
    count: (json['count'] as num).toInt(),
  );
  final int id;
  final HandoverKind kind;
  final HandoverStatus status;
  final String merchantName;
  final String? storeName;
  final String phone;
  final String? address;
  final int count;
}

class CourierErrands {
  const CourierErrands({required this.pickups, required this.counts, required this.taken});
  factory CourierErrands.fromJson(Map<String, dynamic> json) => CourierErrands(
    pickups: [for (final one in json['pickups'] as List<dynamic>) CourierPickup.fromJson(one as Map<String, dynamic>)],
    counts: [for (final one in json['counts'] as List<dynamic>) CourierCount.fromJson(one as Map<String, dynamic>)],
    taken: (json['taken'] as num).toInt(),
  );
  final List<CourierPickup> pickups;
  final List<CourierCount> counts;
  final int taken;
}

class OwnReport {
  const OwnReport({required this.requestId, required this.kind, required this.at, required this.number, required this.amount, required this.caseId, required this.hasLocation, required this.answer, required this.answeredByName});
  factory OwnReport.fromJson(Map<String, dynamic> json) => OwnReport(
    requestId: json['requestId'] as String,
    kind: CourierReportKind.of(json['kind'] as String),
    at: json['at'] as String,
    number: json['number'] == null ? null : json['number'] as String,
    amount: json['amount'] == null ? null : (json['amount'] as num).toInt(),
    caseId: json['caseId'] == null ? null : (json['caseId'] as num).toInt(),
    hasLocation: json['hasLocation'] as bool,
    answer: json['answer'] == null ? null : json['answer'] as String,
    answeredByName: json['answeredByName'] == null ? null : json['answeredByName'] as String,
  );
  final String requestId;
  final CourierReportKind kind;
  final String at;
  final String? number;
  final int? amount;
  final int? caseId;
  final bool hasLocation;
  final String? answer;
  final String? answeredByName;
}

class OwnDayClosing {
  const OwnDayClosing({required this.id, required this.counted, required this.difference, required this.isSettled, required this.objectedAt, required this.canObject});
  factory OwnDayClosing.fromJson(Map<String, dynamic> json) => OwnDayClosing(
    id: (json['id'] as num).toInt(),
    counted: (json['counted'] as num).toInt(),
    difference: (json['difference'] as num).toInt(),
    isSettled: json['isSettled'] as bool,
    objectedAt: json['objectedAt'] == null ? null : json['objectedAt'] as String,
    canObject: json['canObject'] as bool,
  );
  final int id;
  final int counted;
  final int difference;
  final bool isSettled;
  final String? objectedAt;
  final bool canObject;
}

class OwnPastDay {
  const OwnPastDay({required this.day, required this.delivered, required this.commission, required this.pickupPay, required this.closings});
  factory OwnPastDay.fromJson(Map<String, dynamic> json) => OwnPastDay(
    day: json['day'] as String,
    delivered: (json['delivered'] as num).toInt(),
    commission: (json['commission'] as num).toInt(),
    pickupPay: (json['pickupPay'] as num).toInt(),
    closings: [for (final one in json['closings'] as List<dynamic>) OwnDayClosing.fromJson(one as Map<String, dynamic>)],
  );
  final String day;
  final int delivered;
  final int commission;
  final int pickupPay;
  final List<OwnDayClosing> closings;
}

class HandoverItem {
  const HandoverItem({required this.number, required this.recipientName, required this.areaName, required this.codAmount, required this.flaw, required this.note});
  factory HandoverItem.fromJson(Map<String, dynamic> json) => HandoverItem(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    codAmount: json['codAmount'] == null ? null : (json['codAmount'] as num).toInt(),
    flaw: json['flaw'] == null ? null : ReturnFlaw.of(json['flaw'] as String),
    note: json['note'] == null ? null : json['note'] as String,
  );
  final String number;
  final String? recipientName;
  final String? areaName;
  final int? codAmount;
  final ReturnFlaw? flaw;
  final String? note;
}

class PickupCheck {
  const PickupCheck({required this.number, required this.recipientName, required this.areaName, required this.kind, required this.value, required this.seal, required this.needsPhoto, required this.answer});
  factory PickupCheck.fromJson(Map<String, dynamic> json) => PickupCheck(
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    areaName: json['areaName'] == null ? null : json['areaName'] as String,
    kind: PickupCheckKind.of(json['kind'] as String),
    value: json['value'] == null ? null : (json['value'] as num).toInt(),
    seal: json['seal'] == null ? null : json['seal'] as String,
    needsPhoto: json['needsPhoto'] as bool,
    answer: json['answer'] == null ? null : PickupCheckAnswer.of(json['answer'] as String),
  );
  final String number;
  final String? recipientName;
  final String? areaName;
  final PickupCheckKind kind;
  final int? value;
  final String? seal;
  final bool needsPhoto;
  final PickupCheckAnswer? answer;
}

class Handover {
  const Handover({required this.id, required this.kind, required this.status, required this.merchantId, required this.merchantName, required this.storeId, required this.storeName, required this.branchId, required this.branchName, required this.courierId, required this.courierName, required this.openedByName, required this.openedAt, required this.endedAt, required this.confirmedByName, required this.byApp, required this.note, required this.count, required this.notReceived, required this.flawed, required this.items, required this.left, required this.aside});
  factory Handover.fromJson(Map<String, dynamic> json) => Handover(
    id: (json['id'] as num).toInt(),
    kind: HandoverKind.of(json['kind'] as String),
    status: HandoverStatus.of(json['status'] as String),
    merchantId: (json['merchantId'] as num).toInt(),
    merchantName: json['merchantName'] as String,
    storeId: json['storeId'] == null ? null : (json['storeId'] as num).toInt(),
    storeName: json['storeName'] == null ? null : json['storeName'] as String,
    branchId: (json['branchId'] as num).toInt(),
    branchName: json['branchName'] as String,
    courierId: json['courierId'] == null ? null : json['courierId'] as String,
    courierName: json['courierName'] == null ? null : json['courierName'] as String,
    openedByName: json['openedByName'] as String,
    openedAt: json['openedAt'] as String,
    endedAt: json['endedAt'] == null ? null : json['endedAt'] as String,
    confirmedByName: json['confirmedByName'] == null ? null : json['confirmedByName'] as String,
    byApp: json['byApp'] == null ? null : json['byApp'] as bool,
    note: json['note'] == null ? null : json['note'] as String,
    count: (json['count'] as num).toInt(),
    notReceived: (json['notReceived'] as num).toInt(),
    flawed: (json['flawed'] as num).toInt(),
    items: [for (final one in json['items'] as List<dynamic>) HandoverItem.fromJson(one as Map<String, dynamic>)],
    left: [for (final one in json['left'] as List<dynamic>) HandoverItem.fromJson(one as Map<String, dynamic>)],
    aside: [for (final one in json['aside'] as List<dynamic>) PickupCheck.fromJson(one as Map<String, dynamic>)],
  );
  final int id;
  final HandoverKind kind;
  final HandoverStatus status;
  final int merchantId;
  final String merchantName;
  final int? storeId;
  final String? storeName;
  final int branchId;
  final String branchName;
  final String? courierId;
  final String? courierName;
  final String openedByName;
  final String openedAt;
  final String? endedAt;
  final String? confirmedByName;
  final bool? byApp;
  final String? note;
  final int count;
  final int notReceived;
  final int flawed;
  final List<HandoverItem> items;
  final List<HandoverItem> left;
  final List<PickupCheck> aside;
}

class CourierReason {
  const CourierReason({required this.id, required this.kind, required this.parentId, required this.code, required this.label});
  factory CourierReason.fromJson(Map<String, dynamic> json) => CourierReason(
    id: (json['id'] as num).toInt(),
    kind: ReasonKind.of(json['kind'] as String),
    parentId: json['parentId'] == null ? null : (json['parentId'] as num).toInt(),
    code: json['code'] == null ? null : FailureReason.of(json['code'] as String),
    label: json['label'] as String,
  );
  final int id;
  final ReasonKind kind;
  final int? parentId;
  final FailureReason? code;
  final String label;
}

class StopChange {
  const StopChange({required this.id, required this.kind, required this.before, required this.after, required this.dueAt});
  factory StopChange.fromJson(Map<String, dynamic> json) => StopChange(
    id: (json['id'] as num).toInt(),
    kind: ChangeKind.of(json['kind'] as String),
    before: json['before'] == null ? null : json['before'] as String,
    after: json['after'] == null ? null : json['after'] as String,
    dueAt: json['dueAt'] == null ? null : json['dueAt'] as String,
  );
  final int id;
  final ChangeKind kind;
  final String? before;
  final String? after;
  final String? dueAt;
}

class StopProof {
  const StopProof({required this.need, required this.code});
  factory StopProof.fromJson(Map<String, dynamic> json) => StopProof(
    need: ProofNeed.of(json['need'] as String),
    code: json['code'] == null ? null : CodeWay.of(json['code'] as String),
  );
  final ProofNeed need;
  final CodeWay? code;
}

class CourierResultAnswer {
  const CourierResultAnswer({required this.requestId, required this.outcome, required this.message});
  factory CourierResultAnswer.fromJson(Map<String, dynamic> json) => CourierResultAnswer(
    requestId: json['requestId'] as String,
    outcome: ResultOutcome.of(json['outcome'] as String),
    message: json['message'] == null ? null : json['message'] as String,
  );
  final String requestId;
  final ResultOutcome outcome;
  final String? message;
}

class MerchantKey {
  const MerchantKey({required this.id, required this.name, required this.mode, required this.work, required this.powers, required this.isPartner, required this.takesMoney, required this.stores, required this.addresses, required this.tail, required this.createdAt, required this.lastUsedAt, required this.oldWorksUntil, required this.pausedAt, required this.webhook});
  factory MerchantKey.fromJson(Map<String, dynamic> json) => MerchantKey(
    id: (json['id'] as num).toInt(),
    name: json['name'] as String,
    mode: KeyMode.of(json['mode'] as String),
    work: KeyWork.of(json['work'] as String),
    powers: [for (final one in json['powers'] as List<dynamic>) KeyPower.of(one as String)],
    isPartner: json['isPartner'] as bool,
    takesMoney: json['takesMoney'] as bool,
    stores: json['stores'] == null ? null : [for (final one in json['stores'] as List<dynamic>) MemberStore.fromJson(one as Map<String, dynamic>)],
    addresses: [for (final one in json['addresses'] as List<dynamic>) one as String],
    tail: json['tail'] as String,
    createdAt: json['createdAt'] as String,
    lastUsedAt: json['lastUsedAt'] == null ? null : json['lastUsedAt'] as String,
    oldWorksUntil: json['oldWorksUntil'] == null ? null : json['oldWorksUntil'] as String,
    pausedAt: json['pausedAt'] == null ? null : json['pausedAt'] as String,
    webhook: json['webhook'] == null ? null : WebhookState.of(json['webhook'] as String),
  );
  final int id;
  final String name;
  final KeyMode mode;
  final KeyWork work;
  final List<KeyPower> powers;
  final bool isPartner;
  final bool takesMoney;
  final List<MemberStore>? stores;
  final List<String> addresses;
  final String tail;
  final String createdAt;
  final String? lastUsedAt;
  final String? oldWorksUntil;
  final String? pausedAt;
  final WebhookState? webhook;
}

class PartnerAsk {
  const PartnerAsk({required this.id, required this.partnerName, required this.askedAt});
  factory PartnerAsk.fromJson(Map<String, dynamic> json) => PartnerAsk(
    id: (json['id'] as num).toInt(),
    partnerName: json['partnerName'] as String,
    askedAt: json['askedAt'] as String,
  );
  final int id;
  final String partnerName;
  final String askedAt;
}

class ParcelChoice {
  const ParcelChoice({required this.code, required this.number, required this.recipientName, required this.merchantName, required this.branchName});
  factory ParcelChoice.fromJson(Map<String, dynamic> json) => ParcelChoice(
    code: json['code'] as String,
    number: json['number'] as String,
    recipientName: json['recipientName'] == null ? null : json['recipientName'] as String,
    merchantName: json['merchantName'] == null ? null : json['merchantName'] as String,
    branchName: json['branchName'] == null ? null : json['branchName'] as String,
  );
  final String code;
  final String number;
  final String? recipientName;
  final String? merchantName;
  final String? branchName;
}

class TrainingMessage {
  const TrainingMessage({required this.to, required this.text, required this.at});
  factory TrainingMessage.fromJson(Map<String, dynamic> json) => TrainingMessage(
    to: json['to'] as String,
    text: json['text'] as String,
    at: json['at'] as String,
  );
  final String to;
  final String text;
  final String at;
}

class KeyList {
  const KeyList({required this.keys, required this.asks, required this.guideUrl, required this.canGoLive});
  factory KeyList.fromJson(Map<String, dynamic> json) => KeyList(
    keys: [for (final one in json['keys'] as List<dynamic>) MerchantKey.fromJson(one as Map<String, dynamic>)],
    asks: [for (final one in json['asks'] as List<dynamic>) PartnerAsk.fromJson(one as Map<String, dynamic>)],
    guideUrl: json['guideUrl'] as String,
    canGoLive: json['canGoLive'] as bool,
  );
  final List<MerchantKey> keys;
  final List<PartnerAsk> asks;
  final String guideUrl;
  final bool canGoLive;
}

class NewKey {
  const NewKey({required this.key, required this.secret});
  factory NewKey.fromJson(Map<String, dynamic> json) => NewKey(
    key: MerchantKey.fromJson(json['key'] as Map<String, dynamic>),
    secret: json['secret'] as String,
  );
  final MerchantKey key;
  final String secret;
}

class Webhook {
  const Webhook({required this.url, required this.state, required this.waiting, required this.lastOkAt, required this.failingSince, required this.oldSecretUntil});
  factory Webhook.fromJson(Map<String, dynamic> json) => Webhook(
    url: json['url'] as String,
    state: WebhookState.of(json['state'] as String),
    waiting: (json['waiting'] as num).toInt(),
    lastOkAt: json['lastOkAt'] == null ? null : json['lastOkAt'] as String,
    failingSince: json['failingSince'] == null ? null : json['failingSince'] as String,
    oldSecretUntil: json['oldSecretUntil'] == null ? null : json['oldSecretUntil'] as String,
  );
  final String url;
  final WebhookState state;
  final int waiting;
  final String? lastOkAt;
  final String? failingSince;
  final String? oldSecretUntil;
}

class WebhookSecret {
  const WebhookSecret({required this.secret});
  factory WebhookSecret.fromJson(Map<String, dynamic> json) => WebhookSecret(
    secret: json['secret'] == null ? null : json['secret'] as String,
  );
  final String? secret;
}

class KeyRequest {
  const KeyRequest({required this.id, required this.at, required this.method, required this.path, required this.status, required this.code, required this.note, required this.ms});
  factory KeyRequest.fromJson(Map<String, dynamic> json) => KeyRequest(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    method: json['method'] as String,
    path: json['path'] as String,
    status: (json['status'] as num).toInt(),
    code: json['code'] == null ? null : json['code'] as String,
    note: json['note'] == null ? null : json['note'] as String,
    ms: (json['ms'] as num).toInt(),
  );
  final int id;
  final String at;
  final String method;
  final String path;
  final int status;
  final String? code;
  final String? note;
  final int ms;
}

class KeyDelivery {
  const KeyDelivery({required this.id, required this.at, required this.type, required this.status, required this.attempts, required this.number, required this.httpStatus, required this.error, required this.ms, required this.nextAt});
  factory KeyDelivery.fromJson(Map<String, dynamic> json) => KeyDelivery(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    type: ApiEventType.of(json['type'] as String),
    status: DeliveryStatus.of(json['status'] as String),
    attempts: (json['attempts'] as num).toInt(),
    number: json['number'] == null ? null : json['number'] as String,
    httpStatus: json['httpStatus'] == null ? null : (json['httpStatus'] as num).toInt(),
    error: json['error'] == null ? null : json['error'] as String,
    ms: json['ms'] == null ? null : (json['ms'] as num).toInt(),
    nextAt: json['nextAt'] == null ? null : json['nextAt'] as String,
  );
  final int id;
  final String at;
  final ApiEventType type;
  final DeliveryStatus status;
  final int attempts;
  final String? number;
  final int? httpStatus;
  final String? error;
  final int? ms;
  final String? nextAt;
}

class KeyLog {
  const KeyLog({required this.requests, required this.deliveries});
  factory KeyLog.fromJson(Map<String, dynamic> json) => KeyLog(
    requests: [for (final one in json['requests'] as List<dynamic>) KeyRequest.fromJson(one as Map<String, dynamic>)],
    deliveries: [for (final one in json['deliveries'] as List<dynamic>) KeyDelivery.fromJson(one as Map<String, dynamic>)],
  );
  final List<KeyRequest> requests;
  final List<KeyDelivery> deliveries;
}

class IntakePath {
  const IntakePath({required this.path, required this.sample});
  factory IntakePath.fromJson(Map<String, dynamic> json) => IntakePath(
    path: json['path'] as String,
    sample: json['sample'] as String,
  );
  final String path;
  final String sample;
}

class IntakeField {
  const IntakeField({required this.field, required this.path});
  factory IntakeField.fromJson(Map<String, dynamic> json) => IntakeField(
    field: UploadField.of(json['field'] as String),
    path: json['path'] as String,
  );
  final UploadField field;
  final String path;
}

class IntakeProblem {
  const IntakeProblem({required this.id, required this.at, required this.reference, required this.name, required this.phone, required this.text});
  factory IntakeProblem.fromJson(Map<String, dynamic> json) => IntakeProblem(
    id: (json['id'] as num).toInt(),
    at: json['at'] as String,
    reference: json['reference'] == null ? null : json['reference'] as String,
    name: json['name'] == null ? null : json['name'] as String,
    phone: json['phone'] == null ? null : json['phone'] as String,
    text: json['text'] as String,
  );
  final int id;
  final String at;
  final String? reference;
  final String? name;
  final String? phone;
  final String text;
}

class Intake {
  const Intake({required this.lastAt, required this.paths, required this.fields, required this.isSaved, required this.needed, required this.inThousands, required this.asksThousands, required this.created, required this.waiting, required this.refused, required this.problems, required this.changed});
  factory Intake.fromJson(Map<String, dynamic> json) => Intake(
    lastAt: json['lastAt'] == null ? null : json['lastAt'] as String,
    paths: [for (final one in json['paths'] as List<dynamic>) IntakePath.fromJson(one as Map<String, dynamic>)],
    fields: [for (final one in json['fields'] as List<dynamic>) IntakeField.fromJson(one as Map<String, dynamic>)],
    isSaved: json['isSaved'] as bool,
    needed: [for (final one in json['needed'] as List<dynamic>) UploadField.of(one as String)],
    inThousands: json['inThousands'] as bool,
    asksThousands: json['asksThousands'] as bool,
    created: (json['created'] as num).toInt(),
    waiting: (json['waiting'] as num).toInt(),
    refused: (json['refused'] as num).toInt(),
    problems: [for (final one in json['problems'] as List<dynamic>) IntakeProblem.fromJson(one as Map<String, dynamic>)],
    changed: [for (final one in json['changed'] as List<dynamic>) IntakeProblem.fromJson(one as Map<String, dynamic>)],
  );
  final String? lastAt;
  final List<IntakePath> paths;
  final List<IntakeField> fields;
  final bool isSaved;
  final List<UploadField> needed;
  final bool inThousands;
  final bool asksThousands;
  final int created;
  final int waiting;
  final int refused;
  final List<IntakeProblem> problems;
  final List<IntakeProblem> changed;
}
