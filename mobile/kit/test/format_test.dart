import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('الأرقام بفواصل', () {
    expect(formatNumber(0), '0');
    expect(formatNumber(999), '999');
    expect(formatNumber(2150000), '2,150,000');
  });

  test('الهاتف يُقرأ مجموعات، والبحث لا تعنيه الهمزات والتاء المربوطة', () {
    expect(formatPhone('07705550121'), contains('0770 555 0121'));
    expect(foldArabic('حيّ الأُمّة'), foldArabic('حي الامه'));
  });

  test('اليوم بلا ساعة: قرب منتصف الليل بتوقيت بغداد', () {
    final now = DateTime.utc(2026, 12, 25, 22);
    expect(formatDay('2026-12-26', now: now), 'اليوم');
    expect(formatDay('2026-12-27', now: now), 'غداً');
    expect(formatDay('2027-01-03', now: now), '3 كانون الثاني 2027');
  });

  test('الوقت بتوقيت بغداد، ولو كان اليوم في لندن غيره', () {
    final now = DateTime.utc(2026, 12, 25, 22);
    expect(formatMoment('2026-12-25T21:05:00Z', now: now), 'اليوم 12:05\u00A0ص');
    expect(formatMoment('2026-12-25T20:59:00Z', now: now), 'أمس 11:59\u00A0م');
    expect(formatMoment('2026-12-26T21:00:00Z', now: now), 'غداً 12:00\u00A0ص');
    expect(formatMoment('2025-01-02T09:00:00Z', now: now), '2 كانون الثاني 2025 12:00\u00A0م');
  });

  group('حقل الأرقام', () {
    TextEditingValue type(String text, DigitsOnly rule, [int? at]) => rule.formatEditUpdate(
      TextEditingValue.empty,
      TextEditingValue(
        text: text,
        selection: TextSelection.collapsed(offset: at ?? text.length),
      ),
    );

    test('يقبل اللوحة العربية وما نُسخ بفراغات، ولا يزيد على العدد', () {
      expect(type('٠٧٧٠ ٥٥٥-٠١٤٢', const DigitsOnly(11)).text, '07705550142');
      expect(type('077055501429', const DigitsOnly(11)).text, '07705550142');
    });

    test('المؤشر يبقى بعد الرقم نفسه حين تزيد الفواصل', () {
      final typed = type('12500', const DigitsOnly(9, isGrouped: true), 3);
      expect(typed.text, '12,500');
      expect(typed.selection.end, 4);
    });
  });

  test('الاسم الأول كما يُنادى صاحبه', () {
    expect(firstName('زينب فاضل'), 'زينب');
    expect(firstName('أبو ليث الجبوري'), 'أبو ليث');
    expect(firstName('عبد الله حسن'), 'عبد الله');
    expect(firstName('أبو'), 'أبو');
  });
}
