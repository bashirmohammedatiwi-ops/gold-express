import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  AppButton button(WidgetTester tester, String label) =>
      tester.widget<AppButton>(find.widgetWithText(AppButton, label));

  Json packer() => me(job: 'packing', powers: const []);

  testWidgets('موظف التجهيز: من يقف عند الباب أولاً، ثم الرواجع، ثم ما يُجهّز', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(
        places: [place()],
        confirms: [
          handoverRow(kind: 'return'),
          handoverRow(),
        ],
      ),
    });
    await open(tester, server);
    expect(find.text('المندوب عندك الآن'), findsWidgets);
    final count = find.text('عدّها علي حميد: طلبان. تأكد من العدد وسلّمها.');
    expect(count, findsOneWidget);
    expect(tester.getTopLeft(count).dy, lessThan(tester.getTopLeft(find.text('رواجع تستلمها')).dy));
    // لا يضيف طلباً، فلا زر له
    expect(find.byType(BarDiamond), findsNothing);
  });

  testWidgets('تغليف ضعيف والمندوب عنده: يعرف ما عليه قبل أن يجيب', (tester) async {
    var packing = [packingCheck(5, 'نور كاظم'), packingCheck(6, 'سجى عادل', photoId: 7)];
    Answer answered(int id) => (_) {
      packing = packing.where((one) => one['id'] != id).toList();
      return <String, Object?>{};
    };
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(packing: packing),
      'GET /photos/7': (_) => pixel,
      'POST /pickup-checks/5': answered(5),
      'POST /pickup-checks/6': (_) => const Refusal(409, 'already_answered', 'انتهى هذا السؤال'),
    });
    await open(tester, server);
    expect(find.text('الصورة في الطريق إليك.'), findsOneWidget);
    expect(find.byType(PhotoStrip), findsOneWidget);
    expect(find.textContaining('فلا تعويض عنها'), findsNWidgets(2));
    expect(find.text('لا شيء ينتظرك الآن'), findsNothing);

    await tester.tap(find.text('أعيد تغليفها').first);
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /pickup-checks/5'), {'agrees': false});
    expect(find.text('شحنة نور كاظم، الكرادة، عند المندوب علي حميد'), findsNothing);

    await tester.tap(find.text('أرسلها هكذا'));
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /pickup-checks/6'), {'agrees': true});
    expect(find.text('انتهى هذا السؤال'), findsOneWidget);
  });

  testWidgets('يؤكد ما أخذه المندوب، ويرى ما بقي عنده', (tester) async {
    var status = 'confirming';
    Json file() => {
      ...handoverRow(
        status: status,
        over: status == 'done' ? {'confirmedByName': 'ليان سعد', 'byApp': true} : const {},
      ),
      'items': [handoverItem('1', 'نور كاظم'), handoverItem('2', 'سجى عادل')],
      'left': [handoverItem('3', 'عمر فائز')],
    };
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(places: [place()], confirms: [handoverRow()]),
      'GET /handovers/8': (_) => file(),
      'POST /handovers/8/answer': (_) {
        status = 'done';
        return file();
      },
    });
    await open(tester, server);
    await tap(tester, 'أكّد العدد وسلّم');
    expect(find.text('المندوب عندك'), findsOneWidget);
    expect(find.text('بقيت عندك: 1'), findsOneWidget);
    expect(find.text('عمر فائز'), findsOneWidget);
    await slide(tester, 'أخذ 2');
    expect(server.lastTo('POST /handovers/8/answer'), {
      'agrees': true,
      'count': 2,
      'flaws': <Json>[],
    });
    expect(find.text('صار عند الشركة طلبان'), findsOneWidget);
    expect(find.byType(SlideToConfirm), findsNothing);
    await tap(tester, 'افتح ما عند الشركة');
    expect(server.queries['GET /shipments'], containsPair('place', 'company'));
  });

  testWidgets('العدد مختلف: ينتظر عداً جديداً، ومن سبقه زميله يعرف من هو', (tester) async {
    var status = 'confirming';
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(places: [place()], confirms: [handoverRow()]),
      'GET /handovers/8': (_) => {
        ...handoverRow(status: status),
        'items': [handoverItem('1', 'نور كاظم')],
        'left': <Json>[],
      },
      'POST /handovers/8/answer': (body) {
        if (body['agrees'] == true) {
          return const Refusal(409, 'already_answered', 'أكده حيدر علي');
        }
        status = 'counting';
        return {...handoverRow(status: status), 'items': <Json>[], 'left': <Json>[]};
      },
    });
    await open(tester, server);
    await tap(tester, 'أكّد العدد وسلّم');
    await slide(tester, 'أخذ 2');
    expect(find.text('أكده حيدر علي'), findsOneWidget);
    await tap(tester, 'العدد مختلف');
    expect(find.text('المندوب يعدّها من جديد'), findsOneWidget);
    expect(find.text('العدد مختلف'), findsNothing);
    expect(find.text('المندوب عندك'), findsOneWidget, reason: 'لم يسلّمها بعد');
    expect(find.text('سلّمت'), findsNothing);
  });

  testWidgets('الرواجع: يضغط على المعيبة وحدها، ويتراجع عنها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(confirms: [handoverRow(kind: 'return')]),
      'GET /handovers/9': (_) => {
        ...handoverRow(kind: 'return'),
        'items': [handoverItem('1', 'نور كاظم'), handoverItem('2', 'سجى عادل')],
        'left': <Json>[],
      },
      'POST /handovers/9/answer': (_) => handoverRow(kind: 'return'),
    });
    await open(tester, server);
    await tap(tester, 'استلم الرواجع');
    // لا نقول عنها شيئاً قبل أن يراها
    expect(find.text('سليمة'), findsNothing);
    await tap(tester, 'نور كاظم');
    expect(button(tester, 'سجّل المشكلة').onPressed, isNull);
    await tap(tester, 'تالف');
    await tester.enterText(find.byType(TextField), 'الكرتون مبلل');
    await tester.pumpAndSettle();
    await tap(tester, 'سجّل المشكلة');
    await tap(tester, 'سجى عادل');
    await tap(tester, 'ناقص');
    await tap(tester, 'سجّل المشكلة');
    await tap(tester, 'سجى عادل');
    await tap(tester, 'هي سليمة');
    await tap(tester, 'استلمت 1 سليمة، و1 فيها مشكلة');
    expect(server.lastTo('POST /handovers/9/answer'), {
      'agrees': true,
      'count': 2,
      'flaws': [
        {'number': '1', 'flaw': 'damaged', 'note': 'الكرتون مبلل'},
      ],
    });
  });

  testWidgets('راجع أُكد بلا تطبيق: يعترض على واحدة قبل أن تنتهي مدته', (tester) async {
    final row = handoverRow(
      kind: 'return',
      status: 'done',
      over: {'confirmedByName': 'أبو ليث', 'byApp': false, 'objectBy': '2026-12-28T10:40:00Z'},
    );
    var flaw = <String, String?>{};
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /handover-work': (_) => handoverWork(toCheck: [row]),
      'GET /handovers/9': (_) => {
        ...row,
        'items': [handoverItem('1', 'رنا جبار', flaw: flaw['1']), handoverItem('2', 'سجى عادل')],
        'left': <Json>[],
      },
      'POST /handovers/9/objections': (_) {
        flaw = {'1': 'not_received'};
        return {
          ...row,
          'items': [handoverItem('1', 'رنا جبار', flaw: 'not_received')],
          'left': <Json>[],
        };
      },
    });
    await open(tester, server);
    await tap(tester, 'للمندوب');
    await tap(tester, 'رواجع استلمها أبو ليث: 2');
    expect(find.textContaining('عدّها معنا أبو ليث، بلا تطبيق'), findsOneWidget);
    await tap(tester, 'رنا جبار');
    await tap(tester, 'لم أستلمه');
    await tap(tester, 'سجّل المشكلة');
    expect(server.lastTo('POST /handovers/9/objections'), {
      'number': '1',
      'flaw': 'not_received',
      'note': null,
    });
    expect(find.text('سلّمنا 1 سليمة'), findsOneWidget);
  });

  testWidgets('متجران: يختار الموعد لكل متجر، ثم يغيّره أو يلغيه', (tester) async {
    Json? asked;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /handover-work': (_) => handoverWork(
        places: [
          place(),
          place(storeId: 2, name: 'المنصور', ready: 5, pickup: asked),
        ],
      ),
      'POST /pickups': (_) {
        asked = pickup();
        return {'id': 6};
      },
      'PUT /pickups/6': (_) {
        asked = pickup(over: {'when': 'غداً بعد الظهر'});
        return {'ok': true};
      },
      'POST /pickups/6/cancel': (_) {
        asked = null;
        return {'ok': true};
      },
    });
    await open(tester, server);
    await tap(tester, 'للمندوب');
    await tap(tester, 'المنصور 5');
    // الأقرب مختار من البداية
    await tap(tester, 'اطلب المندوب');
    final sent = server.lastTo('POST /pickups')..remove('requestId');
    expect(sent, {'storeId': 2, 'day': '2026-12-27', 'part': 'morning', 'note': null});
    expect(find.text('المندوب يأتيك غداً صباحاً'), findsOneWidget);
    expect(find.widgetWithText(AppButton, 'اطلب المندوب'), findsNothing);
    await tap(tester, 'غيّر الموعد');
    await tap(tester, 'غداً بعد الظهر');
    expect(find.text('المندوب يأتيك غداً بعد الظهر'), findsOneWidget);
    await tap(tester, 'ألغِ الموعد');
    expect(find.widgetWithText(AppButton, 'اطلب المندوب'), findsOneWidget);
    await tap(tester, 'الكرادة 12');
    expect(find.text('الطلبات التي يأخذها (12)'), findsOneWidget);
  });
}
