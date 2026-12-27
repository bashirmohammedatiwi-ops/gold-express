/// ما تحتاجه اختبارات التطبيقين لتقيس شاشة كما يراها الهاتف
library;

import 'package:flutter/services.dart';

/// بخط الاختبارات كل حرف مربع، فلا يقيس شاشة حقيقية. يُنادى داخل runAsync
Future<void> loadFonts() async {
  for (final (family, files) in const [
    ('Alexandria', ['Alexandria']),
    ('IBM Plex Sans Arabic', ['IBMPlexSansArabic-Regular', 'IBMPlexSansArabic-Bold']),
  ]) {
    final loader = FontLoader('packages/dahab_kit/$family');
    for (final file in files) {
      loader.addFont(rootBundle.load('packages/dahab_kit/fonts/$file.ttf'));
    }
    await loader.load();
  }
}
