import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/business/tools.dart';
import 'package:merchant/new_shipment/address_step.dart';
import 'package:merchant/new_shipment/phone_step.dart';
import 'package:merchant/shipments/copied_phone.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> tap(WidgetTester tester, String text) async {
    final found = find.text(text).last;
    await tester.ensureVisible(found);
    await tester.tap(found);
    await tester.pumpAndSettle();
  }

  Future<void> write(WidgetTester tester, String label, String text) async {
    final field = find.descendant(
      of: find.widgetWithText(AppField, label),
      matching: find.byType(TextField),
    );
    await tester.ensureVisible(field);
    await tester.enterText(field, text);
    await tester.pumpAndSettle();
  }

  Future<FakeServer> open(WidgetTester tester, {bool enterNumber = true}) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 1600);
    addTearDown(tester.view.reset);
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: []),
      'POST /shipments': (_) =>
          shipmentFile(over: {'pieces': 3, 'fragile': true, 'parcelSize': 'medium'}),
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    if (enterNumber) await typeOnPad(tester, '07705550121');
    return server;
  }

  Future<void> save(WidgetTester tester) async {
    await write(tester, 'اسم الزبون', 'اسم تجريبي');
    await tap(tester, 'اختر من القائمة');
    await tap(tester, 'الزبير');
    await write(tester, 'أقرب نقطة دالة', 'قرب المدرسة');
    await tap(tester, 'التالي: المبلغ');
    await typeOnPad(tester, '45000');
    final save = tester
        .widget<AppButton>(find.widgetWithText(AppButton, 'احفظ بـ45,000، والتالية'))
        .onPressed!;
    save();
    save();
    await tester.pumpAndSettle();
    await tester.pump(const Duration(milliseconds: 1300));
    await tester.pumpAndSettle();
  }

  test('الرقم المنسوخ يحفظ كل الخانات ولا يغيّر مرجع الوصل', () {
    for (final text in [
      '0770 555 0121',
      '+٩٦٤ ٧٧٠ ٥٥٥ ٠١٢١',
      '00964 (0)770-555-0121',
      '۷۷۰۵۵۵۰۱۲۱',
    ]) {
      expect(copiedPhone(text), '07705550121');
    }
    expect(copiedPhone('7705550121', searching: true), isNull);
    expect(copiedPhone('AB-123'), isNull);
    expect(copiedPhone('07705550121 45000'), isNull);
  });

  testWidgets('إضافة شحنة غير مطبوعة تحدّث جاهزية متجرها فور العودة', (tester) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 1600);
    addTearDown(tester.view.reset);
    var created = false;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /handover-work': (_) => handoverWork(
        places: [
          {...place(ready: created ? 18 : 17), 'unprinted': created ? 1 : 0},
        ],
      ),
      'POST /shipments': (_) {
        created = true;
        return shipmentFile();
      },
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    Finder count(String value) =>
        find.descendant(of: find.byType(QuickTools), matching: find.text(value));
    expect(count('17'), findsOneWidget);
    await tap(tester, 'إنشاء شحنة');
    await tap(tester, 'الكرادة');
    await typeOnPad(tester, '07705550121');
    await save(tester);
    await tester.tap(find.byTooltip('رجوع').last);
    await tester.pumpAndSettle();
    expect(find.text('جاهز للنقل'), findsOneWidget);
    expect(count('17'), findsNothing);
    expect(count('0'), findsOneWidget);
    expect(server.allTo('POST /shipments'), hasLength(1));
    expect(server.allTo('POST /pickups'), isEmpty);
  });

  testWidgets('اللصق بطلب الموظف وحده، ولا تُقتطع رسالة أو يحفظ الهاتف شحنة', (tester) async {
    var reads = 0;
    var copied = '07705550121 45000';
    final messenger = tester.binding.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(SystemChannels.platform, (call) async {
      if (call.method != 'Clipboard.getData') return null;
      reads++;
      return {'text': copied};
    });
    addTearDown(() => messenger.setMockMethodCallHandler(SystemChannels.platform, null));
    final server = await open(tester, enterNumber: false);
    expect(reads, 0);
    await tester.tap(find.byTooltip('الصق رقم الهاتف'));
    await tester.pumpAndSettle();
    expect(reads, 1);
    expect(find.text('هاتف الزبون'), findsOneWidget);
    expect(find.textContaining('انسخ رقم هاتف واحداً'), findsOneWidget);
    copied = '+964 770 555 0121';
    await tester.longPress(find.text('07'));
    await tester.pumpAndSettle();
    expect(reads, 2);
    expect(tester.widget<AddressStep>(find.byType(AddressStep)).form.phone.text, '07705550121');
    expect(server.allTo('POST /shipments'), isEmpty);
  });

  testWidgets('بحث المحافظة أولاً يفرّق بين منطقتين بالاسم نفسه مع الخط الكبير', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await open(tester);
    await tap(tester, 'اختر من القائمة');
    await tester.enterText(
      find.descendant(of: find.byType(SearchBox), matching: find.byType(TextField)),
      'كربلاء، الحسين',
    );
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.text('حي الحسين'), findsOneWidget);
    await tap(tester, 'حي الحسين');
    expect(find.text('حي الحسين، كربلاء'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('الحفظ مرتين لا يكرر الطلب ونسخ رقمه لا ينسخ بيانات الزبون', (tester) async {
    final server = await open(tester);
    await save(tester);
    expect(server.allTo('POST /shipments'), hasLength(1));
    String? copied;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (
      call,
    ) async {
      if (call.method == 'Clipboard.setData') {
        copied = (call.arguments as Map<Object?, Object?>)['text'] as String;
      }
      return null;
    });
    await tap(tester, 'انسخ الرقم');
    expect(copied, '260000001');
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    await tap(tester, 'مريم حسن');
    expect(server.allTo('GET /shipments/260000001'), isNotEmpty);
    expect(server.allTo('POST /shipments'), hasLength(1));
  });

  testWidgets('المنطقة ومواصفات الطرد فقط تنتقل باختياره للشحنة التالية', (tester) async {
    final server = await open(tester);
    await save(tester);
    await typeOnPad(tester, '07705550122');
    await tap(tester, 'الزبير، البصرة');
    expect(find.text('اكتب اسم الزبون'), findsOneWidget);
    await write(tester, 'اسم الزبون', 'زبون آخر');
    await write(tester, 'أقرب نقطة دالة', 'قرب الحديقة');
    await tap(tester, 'التالي: المبلغ');
    await typeOnPad(tester, '25000');
    await tap(tester, 'تفاصيل');
    await tap(tester, 'استخدم هذه المواصفات');
    await tap(tester, 'رجوع إلى المبلغ');
    await tap(tester, 'احفظ بـ25,000، والتالية');
    await passSaved(tester, 'زبون آخر');
    final sent = server.lastTo('POST /shipments');
    expect(sent, containsPair('areaId', 11));
    expect(sent, containsPair('recipientName', 'زبون آخر'));
    expect(sent, containsPair('address', 'قرب الحديقة'));
    expect(sent, containsPair('codAmount', 25000));
    expect(sent, containsPair('pieces', 3));
    expect(sent, containsPair('fragile', true));
    expect(sent, containsPair('parcelSize', 'medium'));
    expect(server.allTo('POST /shipments'), hasLength(2));
    expect(server.allTo('POST /quote'), isEmpty);
  });

  test(
    'اختصارات الدفعة تحترم حق القراءة والمتاجر والمحافظات وتستبعد المنطقة المغلقة والمتكررة',
    () {
      final order = OwnShipment.fromJson(shipmentFile());
      MemberNow member(String job, {Json over = const {}}) =>
          MemberNow.fromJson({...me(job: job, powers: [])['current'] as Json, ...over});
      expect(canShowEntry(member('order_entry'), order), isTrue);
      expect(canShowEntry(member('accountant'), order), isFalse);
      expect(
        canShowEntry(
          member(
            'order_entry',
            over: {
              'stores': [stores.last],
            },
          ),
          order,
        ),
        isFalse,
      );
      expect(
        canShowEntry(
          member(
            'order_entry',
            over: {
              'governorates': ['karbala'],
            },
          ),
          order,
        ),
        isFalse,
      );
      final area = OwnArea.fromJson(areas.first);
      expect(recentAreas([order, order], [area]), [area]);
      expect(recentAreas([order], []), isEmpty);
    },
  );
}
