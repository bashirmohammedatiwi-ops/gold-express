import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:merchant/new_shipment/new_shipment_screen.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';
import 'writing.dart';

void main() {
  setUp(startEmptyPhone);
  const label = '1000060742';
  const check = 'POST /blank-labels/check';
  const create = 'POST /blank-labels/shipments';
  FakeServer clerk({required Answer save}) => FakeServer({
    'GET /me': (_) => me(job: 'order_entry', powers: ['fee.read']),
    check: (body) => {'number': body['number']},
    'POST /customer-lookups': (_) => {
      'id': 'a1',
      'outcome': 'own',
      'suggestion': {'governorate': 'basra', 'areaName': 'الزبير', 'wasDelivered': true},
      'score': {'received': 5, 'refused': 2, 'unreached': 1, 'grade': 71, 'level': 'fair'},
    },
    'POST /customer-lookups/a1/acceptance': (_) => [
      {
        'name': 'مريم حسن',
        'phone2': null,
        'governorate': 'basra',
        'areaId': 11,
        'address': 'قرب جامع الرشيد',
        'wasDelivered': true,
      },
    ],
    create: save,
    'POST /shipments': (_) => shipmentFile(),
  });

  /// الملصق المطبوع من قبل بين التفاصيل، فأكثر الطلبات لا تحتاجه
  Future<void> openLabel(WidgetTester tester) async {
    await press(tester, 'تفاصيل إضافية');
    await press(tester, 'عندي ملصق مطبوع من قبل');
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(360, 1000)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await openLabel(tester);
  }

  Future<void> input(WidgetTester tester, String number) async {
    await tester.enterText(find.byType(TextField).last, number);
    await press(tester, 'تحقّق من الملصق');
  }

  Future<void> saveOrder(WidgetTester tester) async {
    await writeOrder(tester);
    expect(find.text('ملصق جاهز $label، الكرادة'), findsOneWidget);
    await press(tester, 'احفظ الطلب');
  }

  testWidgets('لا يُعامل رابط تتبّع شحنة عادية كرقم ملصق فارغ', (tester) async {
    final server = clerk(save: (_) => shipmentFile(number: label));
    server.label = 'https://tracking.example/track/$label';
    await open(tester, server);
    await press(tester, 'امسح بالكاميرا');
    await press(tester, 'أمام الكاميرا');
    expect(server.allTo(check), isEmpty);
    expect(server.allTo(create), isEmpty);
    server.label = label;
    await press(tester, 'أمام الكاميرا');
    expect(server.allTo(check), [
      {'number': label, 'storeId': 1},
    ]);
  });

  testWidgets('يتحقق من الملصق بالأرقام العربية ولا يخلط بين ملصق جديد وطلب راجع', (tester) async {
    final server = clerk(save: (_) => shipmentFile(number: label));
    await open(tester, server);
    expect(find.text('اطبع دفعة جديدة'), findsNothing);
    await input(tester, '$label-R1');
    expect(server.allTo(check), isEmpty);
    expect(find.textContaining('دون أحرف'), findsOneWidget);
    await input(tester, '١٠٠٠٠٦۰۷۴۲');
    expect(server.lastTo(check), {'number': label, 'storeId': 1});
    expect(find.textContaining('ملصق جاهز $label'), findsOneWidget);
    await tester.tap(find.byTooltip('إزالة الملصق'));
    await tester.pumpAndSettle();
    await press(tester, 'احتفظ بالملصق');
    expect(find.textContaining('ملصق جاهز $label'), findsOneWidget);
    await tester.tap(find.byTooltip('إزالة الملصق'));
    await tester.pumpAndSettle();
    await press(tester, 'أكمل بملصق جديد');
    expect(find.textContaining('ملصق جاهز'), findsNothing);
    expect(server.allTo(create), isEmpty);
  });

  testWidgets('المسح لا ينشئ تلقائياً وفقدان الرد يعيد الحمولة نفسها دون الحفظ بلا إنترنت', (
    tester,
  ) async {
    var failures = 2;
    final server = clerk(
      save: (_) => switch (failures--) {
        2 => throw http.ClientException('offline'),
        1 => const Refusal(503, 'offline', 'الرد لم يصل'),
        _ => shipmentFile(number: label),
      },
    );
    server.label = label;
    await open(tester, server);
    await press(tester, 'امسح بالكاميرا');
    expect(find.textContaining('امسح رمز QR أو الباركود على الملصق الفارغ'), findsOneWidget);
    await press(tester, 'أمام الكاميرا');
    expect(server.allTo(check), [
      {'number': label, 'storeId': 1},
    ]);
    expect(server.allTo(create), isEmpty);
    await saveOrder(tester);
    expect(find.text('لم نتأكد من الحفظ'), findsOneWidget);
    expect(find.text('هاتف الزبون'), findsNothing);
    final first = server.lastTo(create);
    expect(first['labelNumber'], label);
    expect(first['storeId'], 1);
    expect(first['requestId'], isNotEmpty);
    expect(first['codAmount'], 45000);
    expect(first.containsKey('moreParcels'), isFalse);
    await press(tester, 'أعد إرسال الطلب نفسه');
    expect(find.text('لم نتأكد من الحفظ'), findsOneWidget);
    await press(tester, 'أعد إرسال الطلب نفسه');
    expect(server.allTo(create), [first, first, first]);
    expect(server.allTo('POST /shipments'), isEmpty);
    expect(find.text('حُفظ طلب مريم حسن'), findsOneWidget);
    await press(tester, 'طلب آخر');
    expect(find.byTooltip('إزالة الملصق'), findsNothing);
  });

  for (final conflict in [true, false]) {
    testWidgets(
      'تسمح إعادة الإرسال بالتصحيح عند رفض ${conflict ? 'الرقم' : 'المبلغ'} بعد الانقطاع',
      (tester) async {
        var posts = 0;
        final server = clerk(
          save: (_) {
            if (++posts == 1) throw http.ClientException('offline');
            if (conflict) return const Refusal(409, 'label_unavailable', 'هذا الرقم غير متاح');
            return const Refusal(422, 'invalid', 'تحقق من المبلغ', {
              'codAmount': 'راجع مبلغ الطلب',
            });
          },
        );
        await open(tester, server);
        await input(tester, label);
        await saveOrder(tester);
        final first = server.lastTo(create);
        await press(tester, 'أعد إرسال الطلب نفسه');
        expect(server.allTo(create), [first, first]);
        expect(find.text('لم نتأكد من الحفظ'), findsNothing);
        expect(find.text(conflict ? 'هذا الرقم غير متاح' : 'راجع مبلغ الطلب'), findsWidgets);
        expect(find.textContaining(label), findsWidgets);
        expect(server.allTo('POST /shipments'), isEmpty);
      },
    );
  }

  testWidgets('رفض الملصق عند الحفظ لا يسقطه ولا يحوّل الإنشاء إلى المسار العادي', (tester) async {
    final server = clerk(save: (_) => const Refusal(409, 'used_label', 'هذا الملصق مستخدم'));
    await open(tester, server);
    await input(tester, label);
    await saveOrder(tester);
    expect(find.text('هذا الملصق مستخدم'), findsOneWidget);
    expect(find.textContaining('ملصق جاهز $label'), findsOneWidget);
    expect(server.allTo('POST /shipments'), isEmpty);
  });

  testWidgets('الملصق يتبع المتجر المختار ويمنع تبديله ما دام على الطلب', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      check: (body) => {'number': body['number']},
    });
    tester.view
      ..physicalSize = const Size(360, 1000)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await press(tester, 'طلب جديد');
    await openLabel(tester);
    // كل ملصق مطبوع لمتجر بعينه
    expect(find.text('اختر المتجر أولاً'), findsOneWidget);
    expect(find.text('تحقّق من الملصق'), findsNothing);
    await press(tester, 'المنصور');
    await press(tester, 'عندي ملصق مطبوع من قبل');
    expect(find.byTooltip('إصدار ملصقات فارغة'), findsOneWidget);
    expect(find.text('اطبع دفعة جديدة'), findsOneWidget);
    await input(tester, label);
    expect(server.lastTo(check), {'number': label, 'storeId': 2});
    expect(find.text('الكرادة'), findsNothing);
    expect(find.text('ملصق جاهز $label، المنصور'), findsOneWidget);
    expect(server.allTo('POST /shipments'), isEmpty);
  });

  testWidgets('السجل من صفحة الملصق لا يصدر ورقة ولا يطلب دفعات المتاجر الأخرى', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /blank-labels': (_) => {'batches': <Json>[]},
    });
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await press(tester, 'طلب جديد');
    await press(tester, 'الكرادة');
    await openLabel(tester);
    expect(server.allTo('GET /blank-labels'), isEmpty);
    await press(tester, 'دفعاتي السابقة');
    expect(server.queries['GET /blank-labels'], {'storeId': '1'});
    expect(server.allTo('POST /blank-labels'), isEmpty);
  });

  testWidgets('فقد متجر الملصق أثناء الإدخال لا ينقل الطلب إلى المتجر المتبقي', (tester) async {
    var changed = false;
    final server = clerk(save: (_) => shipmentFile(number: label));
    server.answers['GET /me'] = (_) {
      final profile = me(job: 'order_entry', powers: const []);
      return changed
          ? {
              ...profile,
              'current': {
                ...profile['current'] as Json,
                'stores': [stores.last],
              },
            }
          : profile;
    };
    await open(tester, server);
    await input(tester, label);
    await writeIn(tester, 'هاتف الزبون', '0770');
    final container = ProviderScope.containerOf(
      tester.element(find.byType(NewShipmentScreen)),
      listen: false,
    );
    changed = true;
    container.invalidate(meProvider);
    await tester.pumpAndSettle();
    expect(find.text('تغيّر المتجر'), findsOneWidget);
    expect(find.text('هاتف الزبون'), findsNothing);
    await press(tester, 'اترك ما كتبته وابدأ من جديد');
    expect(writtenIn(tester, 'هاتف الزبون'), isEmpty);
    expect(find.text('المنصور'), findsOneWidget);
    expect(find.byTooltip('إزالة الملصق'), findsNothing);
    expect(server.allTo('POST /shipments'), isEmpty);
    expect(server.allTo(create), isEmpty);
  });
}
