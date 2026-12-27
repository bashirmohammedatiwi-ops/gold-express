/// «شحنة جديدة» على كل قياس هاتف: ما يقرره الموظف وزره ظاهران معاً، ولا شيء يُقص
library;

import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  const suggestion = {'governorate': 'basra', 'areaName': 'الزبير', 'wasDelivered': true};
  const score = {'received': 5, 'refused': 2, 'unreached': 1, 'grade': 71, 'level': 'fair'};
  FakeServer clerk() => FakeServer({
    'GET /me': (_) => me(job: 'order_entry', powers: ['fee.read', 'shipments.handover']),
    'POST /customer-lookups': (_) => {
      ...{'id': 'a1', 'outcome': 'own', 'suggestion': suggestion, 'score': score},
    },
    'POST /customer-lookups/a1/acceptance': (_) => [
      {
        ...{'name': 'مريم حسن عبد الزهرة الموسوي', 'phone2': null, 'governorate': 'basra'},
        ...{'areaId': 11, 'address': 'قرب جامع الرشيد', 'wasDelivered': true},
      },
    ],
    'POST /shipments': (_) => shipmentFile(),
  });

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  for (final size in const [Size(360, 640), Size(390, 800)]) {
    for (final light in Brightness.values) {
      testWidgets('${size.height.toInt()}، ${light.name}: من الهاتف إلى الحفظ', (tester) async {
        await tester.runAsync(loadFonts);
        tester.view
          ..devicePixelRatio = 1
          ..physicalSize = size;
        tester.platformDispatcher.platformBrightnessTestValue = light;
        addTearDown(tester.view.reset);
        addTearDown(tester.platformDispatcher.clearAllTestValues);
        await tester.pumpWidget(clerk().app);
        await tester.pumpAndSettle();

        /// اللوحة كلها فوق أزرار الأسفل، ورقمها فوقها
        void padIsWhole(String button) {
          final pad = tester.getRect(find.byType(TypingPad));
          expect(pad.bottom, lessThanOrEqualTo(tester.getRect(find.text(button)).top));
        }

        padIsWhole(size.height < 700 ? 'ملف Excel' : 'عندي ملف Excel');
        await typeOnPad(tester, '07705550121');
        final place = tester.getRect(find.text('البصرة، الزبير'));
        expect(place.bottom, lessThan(tester.getRect(find.text('استعمل بياناته')).top));
        await tap(tester, 'استعمل بياناته');
        await typeOnPad(tester, '45000');
        expect(find.text('يصلك 40,000'), findsOneWidget);
        padIsWhole('احفظ بـ45,000، والتالية');
        await tap(tester, 'تفاصيل');
        await tap(tester, 'رجوع إلى المبلغ');
        await tap(tester, 'احفظ بـ45,000، والتالية');
        expect(find.text('أنهيت (1)، اطبعها واطلب المندوب'), findsOneWidget);
        // تنتهي اللمحة وحدها
        await tester.pump(const Duration(milliseconds: 1300));
        await tester.pumpAndSettle();
        expect(find.text('هاتف الزبون'), findsOneWidget);
        padIsWhole('أنهيت (1)');
      });
    }
  }

  testWidgets('خط مضاعف على هاتف ضيق: لا شيء يُقص', (tester) async {
    await tester.runAsync(loadFonts);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 640);
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(clerk().app);
    await tester.pumpAndSettle();
    await typeOnPad(tester, '07705550121');
    await tap(tester, 'استعمل بياناته');
    await typeOnPad(tester, '45000');
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('التالي: المبلغ'), findsOneWidget);
  });
}
