/// ما تحتاجه اختبارات التطبيقين لتقيس شاشة كما يراها الهاتف
library;

import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'dahab_kit.dart';

/// بخط الاختبارات كل حرف مربع، فلا يقيس شاشة حقيقية. يُنادى داخل runAsync
Future<void> loadFonts() async {
  for (final (family, files) in const [
    ('Alexandria', ['Alexandria']),
    (
      'IBM Plex Sans Arabic',
      [
        'IBMPlexSansArabic-Regular',
        'IBMPlexSansArabic-Medium',
        'IBMPlexSansArabic-SemiBold',
        'IBMPlexSansArabic-Bold',
      ],
    ),
  ]) {
    final loader = FontLoader('packages/dahab_kit/$family');
    for (final file in files) {
      loader.addFont(rootBundle.load('packages/dahab_kit/fonts/$file.ttf'));
    }
    await loader.load();
  }
}

/// يسحب المقبض إلى آخره، بعد ثانية من فتح الشاشة
Future<void> slide(
  WidgetTester tester,
  String label, {
  double part = 1,
  bool waits = true,
  bool settles = true,
}) async {
  if (waits) await tester.pump(const Duration(seconds: 1));
  final track = tester.getRect(find.widgetWithText(SlideToConfirm, 'اسحب: $label'));
  final knob = track.centerRight - const Offset(38, 0);
  await tester.dragFrom(knob, Offset(-(track.width - 76) * part, 0));
  if (settles) {
    await tester.pumpAndSettle();
  } else {
    for (var frame = 0; frame < 5; frame++) {
      await tester.pump(const Duration(milliseconds: 20));
    }
  }
}
