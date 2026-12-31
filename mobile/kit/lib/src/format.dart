/// الأرقام والأوقات كما في اللوحة: أرقام إنكليزية، وتوقيت بغداد
library;

const _baghdad = Duration(hours: 3);
const _months = [
  'كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', //
  'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول',
];

String formatNumber(int value) =>
    value.toString().replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');

/// «اليوم 9:15 م» أو «أمس 6:05 ص»، وغيرهما بالتاريخ. now للاختبار
String formatMoment(String iso, {DateTime? now}) {
  final at = DateTime.parse(iso).toUtc().add(_baghdad);
  final hour = at.hour % 12 == 0 ? 12 : at.hour % 12;
  // مسافة لا تنكسر، حتى لا تنزل «م» وحدها إلى سطر
  final time = '$hour:${'${at.minute}'.padLeft(2, '0')}\u00A0${at.hour < 12 ? 'ص' : 'م'}';
  return '${_dayOf(at, now)} $time';
}

/// يوم اللحظة وحده، لما لا تُعرف ساعته
String formatDate(String iso, {DateTime? now}) =>
    _dayOf(DateTime.parse(iso).toUtc().add(_baghdad), now);

/// يوم بلا ساعة، كما يصل من السيرفر: 2026-01-31
String formatDay(String isoDay, {DateTime? now}) => _dayOf(DateTime.parse('${isoDay}T00Z'), now);

const _weekdays = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];

/// «السبت» ليوم بلا ساعة
String formatWeekday(String isoDay) => _weekdays[DateTime.parse('${isoDay}T00Z').weekday - 1];

/// «الأحد 27 كانون الأول»، ليوم يُكتب كاملاً
String formatFullDay(String isoDay) {
  final day = DateTime.parse('${isoDay}T00Z');
  return '${formatWeekday(isoDay)} ${day.day} ${_months[day.month - 1]}';
}

/// «كانون الأول»
String formatMonth(String isoDay) => _months[DateTime.parse('${isoDay}T00Z').month - 1];

/// اليوم بعد عدد من الأيام
String addDays(String isoDay, int days) =>
    DateTime.parse('${isoDay}T00Z').add(Duration(days: days)).toIso8601String().substring(0, 10);

/// at بتوقيت بغداد
String _dayOf(DateTime at, DateTime? now) {
  final today = (now ?? DateTime.now()).toUtc().add(_baghdad);
  final days = DateTime.utc(
    today.year,
    today.month,
    today.day,
  ).difference(DateTime.utc(at.year, at.month, at.day)).inDays;
  return switch (days) {
    0 => 'اليوم',
    1 => 'أمس',
    -1 => 'غداً',
    _ => '${at.day} ${_months[at.month - 1]}${at.year == today.year ? '' : ' ${at.year}'}',
  };
}

/// «شحنتان» و«5 شحنات» و«14 شحنة»
String countParcels(int count) => switch (count) {
  1 => 'شحنة واحدة',
  2 => 'شحنتان',
  _ => '${formatNumber(count)} ${parcelsWord(count)}',
};

/// الاسم وحده بجانب رقم كبير
String parcelsWord(int count) => (count % 100) >= 3 && (count % 100) <= 10 ? 'شحنات' : 'شحنة';

/// «طلبان» و«5 طلبات» و«14 طلباً»، لتطبيق التاجر
String countOrders(int count) => switch (count) {
  0 => 'لا طلبات',
  1 => 'طلب واحد',
  2 => 'طلبان',
  _ when count % 100 >= 3 && count % 100 <= 10 => '${formatNumber(count)} طلبات',
  _ when count % 100 < 3 => '${formatNumber(count)} طلب',
  _ => '${formatNumber(count)} طلباً',
};

/// «علي»، و«أبو ليث» و«عبد الله» كما يُنادى صاحبهما
String firstName(String fullName) {
  final words = fullName.trim().split(RegExp(r'\s+'));
  return words.take(_startsTwo.contains(words.first) ? 2 : 1).join(' ');
}

const _startsTwo = {'أبو', 'ابو', 'أم', 'ام', 'عبد'};

/// للبحث: الهمزات والتاء المربوطة والتشكيل لا تفرق بين اسمين
String foldArabic(String text) => text
    .replaceAll(RegExp('[ًٌٍَُِّْـ]'), '')
    .replaceAll(RegExp('[أإآ]'), 'ا')
    .replaceAll('ة', 'ه')
    .replaceAll('ى', 'ي')
    .trim();

/// 0770 555 0121، أسهل للقراءة. يُكتب من اليسار
String formatPhone(String phone) => phone.length == 11
    ? '\u200E${phone.substring(0, 4)} ${phone.substring(4, 7)} ${phone.substring(7)}'
    : phone;

const _eastern = '٠١٢٣٤٥٦٧٨٩';

String _latinDigits(String text) =>
    text.replaceAllMapped(RegExp('[$_eastern]'), (one) => '${_eastern.indexOf(one[0]!)}');

/// ما كُتب بلوحة عربية أو نُسخ بفراغات، أرقاماً فقط
String digitsOf(String text) => _latinDigits(text).replaceAll(RegExp(r'\D'), '');

/// رقم مُسح أو كُتب، كما يقارنه السيرفر: parcel-code.ts
String normalizeCode(String code) => _latinDigits(code).replaceAll(RegExp(r'\s'), '').toUpperCase();
