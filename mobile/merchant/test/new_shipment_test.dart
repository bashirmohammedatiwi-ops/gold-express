/// «طلب جديد» على كل قياس هاتف: من الهاتف إلى الحفظ في شاشة واحدة، ولا شيء يُقص
library;

import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';
import 'writing.dart';

void main() {
  setUp(startEmptyPhone);

  const suggestion = {'governorate': 'basra', 'areaName': 'الزبير', 'wasDelivered': true};
  const score = {'received': 5, 'refused': 2, 'unreached': 1, 'grade': 71, 'level': 'fair'};
  FakeServer clerk({bool seesFee = true}) => FakeServer({
    'GET /me': (_) => me(job: 'order_entry', powers: [if (seesFee) 'fee.read']),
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

  Future<void> open(
    WidgetTester tester,
    FakeServer server, {
    Size size = const Size(360, 640),
  }) async {
    await tester.runAsync(loadFonts);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = size;
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  for (final size in const [Size(360, 640), Size(390, 800)]) {
    for (final light in Brightness.values) {
      testWidgets('${size.height.toInt()}، ${light.name}: من الهاتف إلى الحفظ', (tester) async {
        tester.platformDispatcher.platformBrightnessTestValue = light;
        await open(tester, clerk(), size: size);
        await writeIn(tester, 'هاتف الزبون', '07705550121');
        await press(tester, 'استعمل اسمه وعنوانه');
        await writeIn(tester, payment, '45000');
        expect(find.text('الصافي لك'), findsOneWidget);
        // زر الحفظ ظاهر أينما وصل في الشاشة
        expect(tester.getRect(find.text('احفظ الطلب')).bottom, lessThan(size.height));
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await press(tester, 'احفظ الطلب');
        expect(find.text('الطلب عندك الآن، ولم يُرسل بعد'), findsOneWidget);
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await press(tester, 'طلب آخر');
        expect(find.text('هاتف الزبون'), findsOneWidget);
        expect(tester.takeException(), isNull);
      });
    }
  }

  testWidgets('خط مضاعف على هاتف ضيق: الأجرة والصافي مقروءان، والحفظ يكمل', (tester) async {
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    await open(tester, clerk());
    await writeIn(tester, 'هاتف الزبون', '07705550121');
    await press(tester, 'استعمل اسمه وعنوانه');
    await writeIn(tester, payment, '45000');
    for (final text in ['يدفع الزبون', 'أجرة التوصيل', 'الصافي لك', '40,000']) {
      await tester.ensureVisible(find.text(text));
    }
    await press(tester, 'احفظ الطلب');
    await tester.ensureVisible(find.text('اطبع الملصق'));
    expect(tester.takeException(), isNull);
  });

  testWidgets('كتب ثمن بضاعته وحده: نزيد أجرة المنطقة مرة، وتغيير المنطقة يغيّرها', (tester) async {
    const fee = 5000;
    final server = clerk();
    server.answers['POST /quote'] = (body) => {'fee': body['areaId'] == 11 ? fee : fee + 3000};
    await open(tester, server, size: const Size(360, 1500));
    await writeOrder(tester, amount: '30000');
    await press(tester, 'من دون الأجرة');
    expect(find.text('35,000'), findsOneWidget);
    expect(find.text('30,000'), findsWidgets);
    await press(tester, 'الزبير');
    await press(tester, 'حي الحسين');
    expect(find.text('38,000'), findsOneWidget);
    await press(tester, 'احفظ الطلب');
    expect(server.lastTo('POST /shipments'), containsPair('codAmount', 38000));
  });

  testWidgets('موظف بلا صلاحية الأجرة يكتب الإجمالي، ولا نسأل السيرفر عن أجرة', (tester) async {
    final server = clerk(seesFee: false);
    await open(tester, server, size: const Size(360, 1500));
    await writeOrder(tester);
    expect(find.text('مع أجرة التوصيل'), findsOneWidget, reason: 'تلميح تحت الخانة');
    expect(find.text('من دون الأجرة'), findsNothing);
    expect(find.text('الصافي لك'), findsNothing);
    await press(tester, 'احفظ الطلب');
    expect(find.text('الصافي لك'), findsNothing);
    expect(server.allTo('POST /quote'), isEmpty);
  });
}
