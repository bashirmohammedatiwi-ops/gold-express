/// ما يجهّزه مرة ويعمل به كل يوم: بضاعته ومتاجره، وما يفعله ذلك في الطلب
library;

import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';
import 'writing.dart';

void main() {
  setUp(startEmptyPhone);

  Json good(int id, String name, int? price, {bool isActive = true}) => {
    'id': id,
    'name': name,
    'price': price,
    'isActive': isActive,
  };
  final shirts = [
    good(1, 'قميص', 20000),
    good(2, 'حزام', null),
    good(3, 'قديمة', 5000, isActive: false),
  ];

  Future<void> open(WidgetTester tester, FakeServer server) async {
    await tester.runAsync(loadFonts);
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 1800);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  testWidgets('البضاعة: يضيفها بثمنها، ويخفيها بدل حذفها، ليلاً وبخط كبير', (tester) async {
    tester.platformDispatcher
      ..platformBrightnessTestValue = Brightness.dark
      ..textScaleFactorTestValue = 1.6;
    final goods = <Json>[];
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /goods': (_) => goods,
      'POST /goods': (body) {
        goods.add(good(1, body['name'] as String, body['price'] as int?));
        return goods.last;
      },
      'PUT /goods/1': (body) {
        goods[0] = {'id': 1, ...body};
        return goods.first;
      },
    });
    await open(tester, server);
    await press(tester, 'المزيد');
    await press(tester, 'بضاعتي');
    expect(find.textContaining('لا بضاعة محفوظة بعد'), findsOneWidget);
    await press(tester, 'أضف بضاعة');
    await writeIn(tester, 'اسمها', 'قميص أزرق');
    await writeIn(tester, 'ثمن القطعة، اختياري', '20000');
    await press(tester, 'أضفها');
    expect(server.lastTo('POST /goods'), {'name': 'قميص أزرق', 'price': 20000});
    expect(find.text('20,000'), findsOneWidget);
    await expectLater(tester, meetsGuideline(textContrastGuideline));
    await press(tester, 'قميص أزرق');
    await press(tester, 'تظهر في الطلب الجديد');
    await press(tester, 'احفظ');
    expect(server.lastTo('PUT /goods/1'), containsPair('isActive', false));
    expect(find.text('مخفية، لا تظهر في الطلب الجديد'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('يختار بضاعته في الطلب: يمتلئ ثمنها، وما كتبه بيده لا يتغير', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /goods': (_) => shirts,
      'POST /shipments': (_) => shipmentFile(),
    });
    await open(tester, server);
    await press(tester, 'طلب جديد');
    await press(tester, 'المنصور');
    await writeOrder(tester, amount: '');
    await press(tester, 'اختر من بضاعتك');
    expect(find.text('قديمة'), findsNothing);
    await press(tester, 'قميص');
    expect(writtenIn(tester, payment), '20,000');
    await tester.tap(find.byTooltip('زد قميص'));
    await tester.pumpAndSettle();
    // الثمن بلا الأجرة، فتُزاد عليه ويبقى له ثمن بضاعته كاملاً
    expect(writtenIn(tester, payment), '40,000');
    expect(find.text('45,000'), findsOneWidget);
    await writeIn(tester, payment, '38000');
    await tester.tap(find.byTooltip('زد قميص'));
    await tester.pumpAndSettle();
    expect(writtenIn(tester, payment), '38,000');
    await press(tester, 'تفاصيل إضافية');
    // ما اختاره يُكتب على الملصق، فلا وصف ثانٍ
    expect(find.widgetWithText(AppField, 'البضاعة'), findsNothing);
    await press(tester, 'احفظ الطلب');
    final sent = server.lastTo('POST /shipments');
    expect(sent['goods'], [
      {'goodId': 1, 'count': 3},
    ]);
    expect(sent['description'], isNull);
    expect(sent['codAmount'], 43000);
  });

  testWidgets('من لا يرى الأجرة: يختار البضاعة ويكتب المبلغ كله بنفسه', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'order_entry', powers: const []),
      'GET /goods': (_) => shirts,
    });
    await open(tester, server);
    await press(tester, 'اختر من بضاعتك');
    await press(tester, 'قميص');
    expect(writtenIn(tester, payment), isEmpty);
  });

  testWidgets('تعديل طلب من بضاعته لا يمحوها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => shipmentFile(
        over: {
          'description': 'قميص ×2',
          'goods': [
            {'goodId': 1, 'name': 'قميص', 'count': 2},
          ],
        },
      ),
      'PUT /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    await press(tester, 'الطلبات');
    await press(tester, 'مريم حسن');
    await press(tester, 'عدّل الطلب');
    await press(tester, 'احفظ التعديل');
    final sent = server.lastTo('PUT /shipments/260000001');
    expect(sent['goods'], [
      {'goodId': 1, 'count': 2},
    ]);
    expect(sent['description'], isNull);
  });

  testWidgets('متجر ثانٍ: يعرف ما يصير بحسابه، والانقطاع لا يخرجه من الشاشة', (tester) async {
    var isOffline = true;
    final stores = <Json>[];
    Json store(int id, String name, String? address) => {
      ...{'id': id, 'name': name, 'address': address},
      ...{'isActive': true, 'branchName': 'فرع النجف'},
    };
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /stores': (_) => stores,
      'POST /stores': (body) {
        if (isOffline) throw http.ClientException('no network');
        stores
          ..add(store(1, 'أزياء ليان', null))
          ..add(store(2, body['name'] as String, body['address'] as String?));
        return {
          'stores': stores,
          'keysToFix': ['متجر الموقع'],
        };
      },
    });
    await open(tester, server);
    await press(tester, 'المزيد');
    await press(tester, 'متاجري');
    expect(find.textContaining('حسابك متجر واحد'), findsOneWidget);
    await press(tester, 'أضف متجراً');
    expect(find.textContaining('يصير حسابك متجرين'), findsOneWidget);
    await writeIn(tester, 'اسمه', 'فرع الكوفة');
    await press(tester, 'أضفه');
    expect(find.textContaining('تعذر الاتصال'), findsOneWidget);
    isOffline = false;
    await press(tester, 'أضفه');
    expect(server.lastTo('POST /stores'), {'name': 'فرع الكوفة', 'address': null});
    expect(find.text('فرع الكوفة'), findsOneWidget);
    expect(find.textContaining('بهذه المفاتيح: متجر الموقع'), findsOneWidget);
  });

  testWidgets('إعلاناتنا على هاتفه: يوقفها ويعيدها، ولا تظهر ورسائلنا مطفأة', (tester) async {
    bool? isStopped = false;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /phone-messages': (_) => {'isStopped': isStopped},
      'PUT /phone-messages': (body) {
        isStopped = body['stop'] as bool;
        return {'isStopped': isStopped};
      },
    });
    await open(tester, server);
    await press(tester, 'المزيد');
    await press(tester, 'بيانات حسابك');
    await press(tester, 'إعلاناتنا رسالة على هاتفك');
    expect(server.lastTo('PUT /phone-messages'), {'stop': true});
    expect(find.textContaining('وحدها. ورمز الدخول'), findsOneWidget);
  });

  testWidgets('من يجهّز لا يرى بضاعة ولا متاجر في «المزيد»', (tester) async {
    await open(
      tester,
      FakeServer({
        'GET /me': (_) => me(job: 'packing', powers: const []),
        'GET /handover-work': (_) => handoverWork(places: [place(ready: 1)]),
      }),
    );
    await press(tester, 'المزيد');
    expect(find.text('بضاعتي'), findsNothing);
    expect(find.text('متاجري'), findsNothing);
  });
}
