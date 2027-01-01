import 'package:dahab_kit/dahab_kit.dart';

/// العدد المعروض يحدد الترتيب والشحنات التي تنفتح. القطع تخص جميع الشحنات.
enum ReportMeasure {
  orders('الطلبات'),
  pieces('القطع'),
  collected('التحصيل'),
  arrived('الواصل'),
  returned('الراجع');

  const ReportMeasure(this.label);
  final String label;

  Map<String, Object> get filters => switch (this) {
    arrived || collected => {'mark': 'created', 'place': 'arrived'},
    returned => {'mark': 'returned'},
    orders || pieces => {'mark': 'created'},
  };
}

/// كل كلمة تطابق جزءاً من الاسم أو المتجر من دون الاعتماد على ترتيب الكلمات.
bool reportMatches(String query, String name, String? store) {
  final key = normalizeCode(foldArabic('$name ${store ?? ''}'));
  return foldArabic(query).split(RegExp(r'\s+')).every((part) => key.contains(normalizeCode(part)));
}
