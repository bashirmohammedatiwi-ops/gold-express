/// كتابة طلب جديد في الاختبارات، كما يكتبه الموظف في الشاشة الواحدة
library;

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

Finder fieldOf(String label) =>
    find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField));

String writtenIn(WidgetTester tester, String label) =>
    tester.widget<TextField>(fieldOf(label)).controller!.text;

Future<void> writeIn(WidgetTester tester, String label, String text) async {
  await tester.ensureVisible(fieldOf(label));
  await tester.enterText(fieldOf(label), text);
  await tester.pumpAndSettle();
}

Future<void> press(WidgetTester tester, String label) async {
  final target = find.text(label).last;
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

const payment = 'كم يدفع الزبون؟';

/// كل ما يلزم لطلب، بعد أن يختار متجره إن سُئل عنه
Future<void> writeOrder(
  WidgetTester tester, {
  String phone = '07705550121',
  String name = 'مريم حسن',
  String address = 'قرب جامع الرشيد',
  String amount = '45000',
}) async {
  await writeIn(tester, 'هاتف الزبون', phone);
  await writeIn(tester, 'اسم الزبون', name);
  await press(tester, 'اختر المنطقة');
  await press(tester, 'الزبير');
  await writeIn(tester, 'أقرب نقطة دالة', address);
  if (amount.isNotEmpty) await writeIn(tester, payment, amount);
}

Future<void> pasteMessage(WidgetTester tester, String message) async {
  await press(tester, 'ألصق رسالة الزبون');
  await tester.enterText(find.byType(TextField), message);
  await tester.pumpAndSettle();
  await press(tester, 'املأ الطلب منها');
}
