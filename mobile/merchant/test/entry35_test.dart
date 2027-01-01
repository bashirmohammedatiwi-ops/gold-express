import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/new_shipment/customer_card.dart';
import 'package:merchant/new_shipment/new_shipment_screen.dart';
import 'package:merchant/shipments/copied_phone.dart';

import 'fake_server.dart';
import 'writing.dart';

void main() {
  setUp(startEmptyPhone);

  Future<FakeServer> open(WidgetTester tester) async {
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
    return server;
  }

  /// ضغطتان متتاليتان لا تحفظان طلبين
  Future<void> save(WidgetTester tester) async {
    await writeOrder(tester, name: 'اسم تجريبي', address: 'قرب المدرسة');
    final save = tester.widget<AppButton>(find.widgetWithText(AppButton, 'احفظ الطلب')).onPressed!;
    save();
    save();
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

  testWidgets('بعد الحفظ يذهب إلى «للمندوب»، والطلب الجديد في عددها', (tester) async {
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
      'GET /shipments/260000001': (_) => shipmentFile(),
      'POST /labels/printed': (_) => {'ok': true},
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    expect(find.text('17 طلباً عندك، لم تُرسل بعد'), findsOneWidget);
    await press(tester, 'طلب جديد');
    await press(tester, 'الكرادة');
    await save(tester);
    expect(find.textContaining('اطلب المندوب'), findsNothing, reason: 'الملصق أولاً');
    await press(tester, 'اطبع الملصق');
    await press(tester, 'طبعته من قبل');
    expect(server.lastTo('POST /labels/printed'), {
      'numbers': ['260000001'],
    });
    await press(tester, 'اطلب المندوب (18 طلباً)');
    expect(find.text('18 طلباً عندك، لم تُرسل بعد'), findsOneWidget);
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
    final server = await open(tester);
    expect(reads, 0);
    await tester.tap(find.byTooltip('الصق رقم الهاتف'));
    await tester.pumpAndSettle();
    expect(reads, 1);
    expect(find.text('هاتف الزبون'), findsOneWidget);
    expect(find.textContaining('انسخ رقماً واحداً'), findsOneWidget);
    copied = '+964 770 555 0121';
    await tester.tap(find.byTooltip('الصق رقم الهاتف'));
    await tester.pumpAndSettle();
    expect(reads, 2);
    expect(writtenIn(tester, 'هاتف الزبون'), '07705550121');
    expect(server.allTo('POST /shipments'), isEmpty);
  });

  testWidgets('بحث المحافظة أولاً يفرّق بين منطقتين بالاسم نفسه مع الخط الكبير', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await open(tester);
    await press(tester, 'اختر المنطقة');
    await tester.enterText(
      find.descendant(of: find.byType(SearchBox), matching: find.byType(TextField)),
      'كربلاء، الحسين',
    );
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pumpAndSettle();
    expect(find.text('حي الحسين'), findsOneWidget);
    await press(tester, 'حي الحسين');
    expect(find.text('المنطقة في كربلاء'), findsOneWidget);
    expect(find.text('حي الحسين'), findsOneWidget);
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
    await press(tester, 'انسخ الرقم');
    expect(copied, '260000001');
    await tester.pump(const Duration(seconds: 5));
    await tester.pumpAndSettle();
    expect(server.allTo('GET /shipments/260000001'), isEmpty);
    await press(tester, 'مريم حسن');
    expect(server.allTo('GET /shipments/260000001'), isNotEmpty);
    expect(server.allTo('POST /shipments'), hasLength(1));
  });

  testWidgets('المنطقة ومواصفات الطرد فقط تنتقل باختياره للشحنة التالية', (tester) async {
    final server = await open(tester);
    await save(tester);
    await press(tester, 'طلب آخر');
    expect(find.text('آخر مناطقك:'), findsOneWidget);
    await press(tester, 'الزبير، البصرة');
    expect(writtenIn(tester, 'اسم الزبون'), isEmpty);
    await writeIn(tester, 'هاتف الزبون', '07705550122');
    await writeIn(tester, 'اسم الزبون', 'زبون آخر');
    await writeIn(tester, 'أقرب نقطة دالة', 'قرب الحديقة');
    await writeIn(tester, payment, '25000');
    await press(tester, 'تفاصيل إضافية');
    await press(tester, 'استعمل هذه المواصفات');
    await press(tester, 'احفظ الطلب');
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
