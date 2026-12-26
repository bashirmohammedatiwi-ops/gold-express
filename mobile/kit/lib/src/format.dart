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
  final today = (now ?? DateTime.now()).toUtc().add(_baghdad);
  final days = DateTime.utc(
    today.year,
    today.month,
    today.day,
  ).difference(DateTime.utc(at.year, at.month, at.day)).inDays;
  final hour = at.hour % 12 == 0 ? 12 : at.hour % 12;
  final time = '$hour:${'${at.minute}'.padLeft(2, '0')} ${at.hour < 12 ? 'ص' : 'م'}';
  final day = switch (days) {
    0 => 'اليوم',
    1 => 'أمس',
    -1 => 'غداً',
    _ => '${at.day} ${_months[at.month - 1]}${at.year == today.year ? '' : ' ${at.year}'}',
  };
  return '$day $time';
}

String firstName(String fullName) => fullName.trim().split(RegExp(r'\s+')).first;

const _eastern = '٠١٢٣٤٥٦٧٨٩';

/// ما كُتب بلوحة عربية أو نُسخ بفراغات، أرقاماً فقط
String digitsOf(String text) => text
    .replaceAllMapped(RegExp('[$_eastern]'), (one) => '${_eastern.indexOf(one[0]!)}')
    .replaceAll(RegExp(r'\D'), '');
