import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:merchant/session/me.dart';

import 'fake_server.dart';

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

  Future<void> tap(WidgetTester tester, String text) async {
    final target = find.text(text).last;
    await tester.ensureVisible(target);
    await tester.pumpAndSettle();
    await tester.tap(target);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(360, 1000)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tap(tester, 'ملصق جاهز');
  }

  Future<void> input(WidgetTester tester, String number) async {
    await tester.enterText(find.byType(TextField).last, number);
    await tap(tester, 'تحقّق من الملصق');
  }

  Future<void> saveOrder(WidgetTester tester) async {
    await typeOnPad(tester, '07705550121');
    await tap(tester, 'استعمل بياناته');
    await typeOnPad(tester, '45000');
    expect(find.text('ملصق $label · الكرادة'), findsOneWidget);
    await tap(tester, 'احفظ بـ45,000، والتالية');
  }

  testWidgets('لا يُعامل رابط تتبّع شحنة عادية كرقم ملصق فارغ', (tester) async {
    final server = clerk(save: (_) => shipmentFile(number: label));
    server.label = 'https://tracking.example/track/$label';
    await open(tester, server);
    await tap(tester, 'امسح بالكاميرا');
    await tap(tester, 'أمام الكاميرا');
    expect(server.allTo(check), isEmpty);
    expect(server.allTo(create), isEmpty);
    server.label = label;
    await tap(tester, 'أمام الكاميرا');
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
    expect(find.textContaining('ملصق جاهز · $label'), findsOneWidget);
    await tester.tap(find.byTooltip('إزالة الملصق'));
    await tester.pumpAndSettle();
    await tap(tester, 'احتفظ بالملصق');
    expect(find.textContaining('ملصق جاهز · $label'), findsOneWidget);
    await tester.tap(find.byTooltip('إزالة الملصق'));
    await tester.pumpAndSettle();
    await tap(tester, 'متابعة بملصق جديد');
    expect(find.text('ملصق جاهز'), findsOneWidget);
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
    await tap(tester, 'امسح بالكاميرا');
    expect(find.textContaining('امسح رمز QR أو الباركود على الملصق الفارغ'), findsOneWidget);
    await tap(tester, 'أمام الكاميرا');
    expect(server.allTo(check), [
      {'number': label, 'storeId': 1},
    ]);
    expect(server.allTo(create), isEmpty);
    await saveOrder(tester);
    expect(find.text('لم نتأكد من الحفظ'), findsOneWidget);
    expect(find.byType(TypingPad), findsNothing);
    final first = server.lastTo(create);
    expect(first['labelNumber'], label);
    expect(first['storeId'], 1);
    expect(first['requestId'], isNotEmpty);
    expect(first['codAmount'], 45000);
    expect(first.containsKey('moreParcels'), isFalse);
    await tap(tester, 'أعد إرسال الشحنة نفسها');
    expect(find.text('لم نتأكد من الحفظ'), findsOneWidget);
    await tap(tester, 'أعد إرسال الشحنة نفسها');
    expect(server.allTo(create), [first, first, first]);
    expect(server.allTo('POST /shipments'), isEmpty);
    await tester.pump(const Duration(milliseconds: 1300));
    await tester.pumpAndSettle();
    expect(find.text('ملصق جاهز'), findsOneWidget);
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
        await tap(tester, 'أعد إرسال الشحنة نفسها');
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
    expect(find.textContaining('ملصق جاهز · $label'), findsOneWidget);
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
    await tap(tester, 'إنشاء شحنة');
    await tap(tester, 'ملصق جاهز');
    expect(server.allTo(check), isEmpty);
    expect(find.text('رقم الملصق'), findsNothing);
    expect(find.text('لأي متجر هذا الملصق؟'), findsOneWidget);
    await tap(tester, 'المنصور');
    expect(find.byTooltip('إصدار ملصقات فارغة'), findsOneWidget);
    expect(find.text('اطبع دفعة جديدة'), findsOneWidget);
    await input(tester, label);
    expect(server.lastTo(check), {'number': label, 'storeId': 2});
    expect(find.text('الكرادة'), findsNothing);
    expect(find.text('ملصق جاهز · $label · المنصور'), findsOneWidget);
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
    await tap(tester, 'إنشاء شحنة');
    await tap(tester, 'الكرادة');
    await tester.tap(find.byTooltip('ملصق جاهز'));
    await tester.pumpAndSettle();
    expect(server.allTo('GET /blank-labels'), isEmpty);
    await tap(tester, 'دفعاتي السابقة');
    expect(server.queries['GET /blank-labels'], {'storeId': '1'});
    expect(server.allTo('POST /blank-labels'), isEmpty);
  });

  testWidgets('فقد متجر الملصق أثناء الإدخال لا ينقل الشحنة إلى المتجر المتبقي', (tester) async {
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
    await typeOnPad(tester, '0770');
    final container = ProviderScope.containerOf(
      tester.element(find.byType(TypingPad)),
      listen: false,
    );
    changed = true;
    container.invalidate(meProvider);
    await tester.pumpAndSettle();
    expect(find.text('تغيّر موقع التجهيز'), findsOneWidget);
    expect(find.byType(TypingPad), findsNothing);
    await tap(tester, 'اترك المسودة وابدأ من جديد');
    expect(tester.widget<TypingPad>(find.byType(TypingPad)).field.text, isEmpty);
    expect(find.text('المنصور'), findsOneWidget);
    expect(find.byTooltip('إزالة الملصق'), findsNothing);
    expect(server.allTo('POST /shipments'), isEmpty);
    expect(server.allTo(create), isEmpty);
  });
}
