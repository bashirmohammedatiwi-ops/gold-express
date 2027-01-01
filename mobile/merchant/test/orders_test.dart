import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Finder field(String label) =>
      find.descendant(of: find.widgetWithText(AppField, label), matching: find.byType(TextField));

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

  Future<void> back(WidgetTester tester) async {
    await tester.tap(find.byTooltip('رجوع').last);
    await tester.pumpAndSettle();
  }

  Future<void> write(WidgetTester tester, String label, String text) async {
    await tester.enterText(field(label), text);
    await tester.pumpAndSettle();
  }

  /// خانة البحث في أعلى الطلبات
  Future<void> search(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField), text);
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
  }

  testWidgets('المندوب واقف عنده: زر الطلبات يؤكد العدد، لا يبدأ التجهيز من جديد', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /handover-work': (_) => handoverWork(places: [place()], confirms: [handoverRow()]),
    });
    await open(tester, server);
    await tap(tester, 'الطلبات');
    expect(find.text('جهّزها للمندوب'), findsNothing);
    await tap(tester, 'أكّد العدد وسلّم');
    expect(find.text('المندوب عندك الآن'), findsWidgets);
  });

  testWidgets('الطلبات بأماكنها: المكان والبحث يصلان السيرفر، والصفحة تعود إليهما', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    await tap(tester, 'الطلبات');
    // يبدأ بما عنده، لأنه ما تحركه يده
    expect(server.queries['GET /shipments'], {'view': 'running', 'place': 'yours'});
    expect(find.text('لم يأخذها المندوب منك بعد.'), findsOneWidget);
    await tap(tester, 'راجعة');
    expect(server.queries['GET /shipments'], {'view': 'returning', 'place': 'back'});
    await search(tester, 'مريم');
    // البحث يجده أينما كان
    expect(server.queries['GET /shipments'], containsPair('q', 'مريم'));
    expect(server.queries['GET /shipments'], isNot(contains('place')));
    await tap(tester, 'مريم حسن');
    expect(find.text('أرسل التتبع'), findsOneWidget);
    await back(tester);
    expect(find.text('نتائج البحث: 1'), findsOneWidget, reason: 'يعود إلى نتائجه');
    await search(tester, '');
    await tap(tester, 'وصلت اليوم');
    await tap(tester, 'كل ما وصل');
    expect(server.queries['GET /shipments'], {'view': 'delivered', 'place': 'arrived'});
  });

  testWidgets('يصفّي بمتجر ومحافظة ويحفظ اختياره في البحث والتصدير وعند العودة من الشحنة', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments': (_) => page([
        shipment(over: {'reference': 'R-55'}),
      ]),
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    await tap(tester, 'الطلبات');
    await tap(tester, 'صفِّ');
    await tap(tester, 'الكرادة');
    await tap(tester, 'البصرة');
    await tap(tester, 'اعرض الطلبات');
    const narrowed = {'storeId': '1', 'governorate': 'basra'};
    expect(server.queries['GET /shipments'], {...narrowed, 'view': 'running', 'place': 'yours'});
    expect(find.textContaining('260000001 · وصل R-55'), findsOneWidget);
    await tap(tester, 'راجعة');
    expect(server.queries['GET /shipments'], {...narrowed, 'view': 'returning', 'place': 'back'});
    await search(tester, 'مريم');
    expect(server.queries['GET /shipments'], {...narrowed, 'view': 'returning', 'q': 'مريم'});
    final download = tester.widget<DownloadAction>(find.byType(DownloadAction));
    expect(download.filters, {...narrowed, 'storeId': 1, 'view': 'returning', 'q': 'مريم'});
    await tap(tester, 'مريم حسن');
    await back(tester);
    expect(find.text('البصرة · الكرادة'), findsOneWidget);
    expect(find.text('مريم حسن'), findsOneWidget);
    await search(tester, '');
    expect(find.text('البصرة · الكرادة'), findsOneWidget);
    await tap(tester, 'ألغِ التصفية');
    expect(server.queries['GET /shipments'], {'view': 'returning', 'place': 'back'});
  });

  testWidgets('الموظف لا يختار متجراً أو محافظة خارج نطاقه، والتصفية تسري على الصفحة التالية', (
    tester,
  ) async {
    final login = me(job: 'customer_service', powers: []);
    (login['current'] as Json)['governorates'] = ['basra', 'najaf'];
    final server = FakeServer({
      'GET /me': (_) => login,
      'GET /shipments': (_) => {
        ...page([shipment()]),
        'nextCursor': 71,
      },
    });
    await open(tester, server);
    await tap(tester, 'الطلبات');
    await tap(tester, 'صفِّ');
    expect(find.text('كل المتاجر'), findsNothing);
    expect(find.text('بغداد'), findsNothing);
    await tap(tester, 'البصرة');
    await tap(tester, 'اعرض الطلبات');
    await tap(tester, 'عرض الأقدم');
    expect(server.queries['GET /shipments'], {
      'view': 'running',
      'place': 'yours',
      'governorate': 'basra',
      'cursor': '71',
    });
  });

  testWidgets('عدد اليوم يفتح المسلّمة اليوم فقط ويمكن توسيعه والفرز والتصدير', (tester) async {
    final server = FakeServer({'GET /me': (_) => me()});
    await open(tester, server);
    await tap(tester, 'الطلبات');
    await tap(tester, 'وصلت اليوم');
    expect(server.queries['GET /shipments'], {
      'view': 'delivered',
      'place': 'arrived',
      'mark': 'today',
    });
    await tap(tester, 'كل ما وصل');
    expect(server.queries['GET /shipments'], {'view': 'delivered', 'place': 'arrived'});
    await tap(tester, 'صفِّ');
    await tap(tester, 'المبلغ');
    await tap(tester, 'الأعلى أولاً');
    await tap(tester, 'اعرض الطلبات');
    const sorted = {'view': 'delivered', 'place': 'arrived', 'sort': 'codAmount', 'order': 'desc'};
    expect(server.queries['GET /shipments'], sorted);
    expect(tester.widget<DownloadAction>(find.byType(DownloadAction)).filters, sorted);
    await tap(tester, 'ألغِ التصفية');
    expect(find.text('صفِّ'), findsOneWidget);
    expect(server.queries['GET /shipments'], {'view': 'delivered', 'place': 'arrived'});
  });

  Future<void> openOrder(WidgetTester tester, FakeServer server) async {
    await open(tester, server);
    await tap(tester, 'الطلبات');
    await tap(tester, 'مريم حسن');
  }

  testWidgets('قبل الاستلام: تُعدّل وتُلغى. وبعده لا', (tester) async {
    var file = shipmentFile();
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'PUT /shipments/260000001': (_) => file,
      'POST /shipments/260000001/cancel': (_) => file = shipmentFile(
        over: {
          'mayEdit': false,
          'title': 'ملغاة',
          'stage': null,
          'tone': 'bad',
          'customerText': null,
        },
      ),
    });
    await openOrder(tester, server);
    await tap(tester, 'عدّل الطلب');
    await write(tester, 'أقرب نقطة دالة', 'مقابل المدرسة');
    await tap(tester, 'احفظ التعديل');
    expect(server.lastTo('PUT /shipments/260000001')['address'], 'مقابل المدرسة');
    await tap(tester, 'ألغِ الطلب');
    await tap(tester, 'نعم، ألغه');
    expect(find.text('عدّل الطلب'), findsNothing);
    expect(find.text('ألغِ الطلب'), findsNothing);
    expect(find.text('أرسل التتبع'), findsNothing);
  });

  Future<void> openChange(WidgetTester tester, String what) async {
    await tap(tester, 'غيّر العنوان أو الموعد أو المبلغ');
    await tap(tester, what);
  }

  testWidgets('بعد الاستلام: يغيّر العنوان، ويرى من يؤكده، ويتراجع', (tester) async {
    Json file = pickedUp();
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'POST /shipments/260000001/changes': (_) => file = pickedUp(
        changes: [change('address', before: 'قرب جامع الرشيد', after: 'قرب مدرسة الفرات')],
        over: {'address': 'قرب مدرسة الفرات'},
      ),
      'POST /shipments/260000001/changes/7/withdraw': (_) => file = pickedUp(),
    });
    await openOrder(tester, server);
    await openChange(tester, 'العنوان');
    await write(tester, 'أقرب نقطة دالة', 'قرب مدرسة الفرات');
    await tap(tester, 'أكد التغيير');
    expect(server.lastTo('POST /shipments/260000001/changes'), containsPair('kind', 'address'));
    expect(find.textContaining('ينتظر تأكيد الفرع. كان: قرب جامع الرشيد'), findsOneWidget);
    await tap(tester, 'غيّر العنوان أو الموعد أو المبلغ');
    expect(find.text('ينتظر تأكيد الفرع'), findsWidgets, reason: 'لا يُطلب مرتين');
    await back(tester);
    await tap(tester, 'ألغِ التغيير');
    expect(find.textContaining('ينتظر تأكيد الفرع'), findsNothing);
  });

  testWidgets('المدفوعة: لا يُحفظ العنوان إلا برمز صاحب الحساب، أو يُحوّل لموظف', (tester) async {
    final file = pickedUp(ways: {'address': 'owner_code'});
    final server = FakeServer({
      'GET /me': (_) => me(job: 'customer_service', powers: []),
      'GET /shipments/260000001': (_) => file,
      'POST /shipments/260000001/change-code': (_) => {'from': 'message', 'tail': '47'},
      'POST /shipments/260000001/changes': (_) => file,
    });
    await openOrder(tester, server);
    await openChange(tester, 'العنوان');
    expect(find.text('أكد التغيير'), findsNothing, reason: 'الرمز أولاً');
    await tap(tester, 'أؤكده برمز');
    await write(tester, 'الرمز الذي وصل هاتف صاحب الحساب، وآخره 47', '123456');
    final save = tester.widget<AppButton>(find.widgetWithText(AppButton, 'أكد التغيير'));
    expect(save.onPressed, isNotNull);
    await tap(tester, 'بلا رمز، حوّله لموظف');
    final sent = server.lastTo('POST /shipments/260000001/changes');
    expect(sent, containsPair('toStaff', true));
    expect(sent, isNot(contains('code')));
  });

  testWidgets('موعد جديد من أيامه، والإيقاف بعد سؤال', (tester) async {
    final file = pickedUp(ways: {'cancel': 'staff'});
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => file,
      'POST /shipments/260000001/changes': (_) => file,
    });
    await openOrder(tester, server);
    await openChange(tester, 'الموعد');
    // «غداً» أو «اليوم» إذا قرب، فيُكتب كما يكتبه التطبيق
    await tap(tester, '${formatDay('2026-12-30')}، ${formatWeekday('2026-12-30')}');
    await tap(tester, 'أكد التغيير');
    expect(
      server.lastTo('POST /shipments/260000001/changes'),
      allOf(containsPair('kind', 'date'), containsPair('value', '2026-12-30')),
    );
    await tap(tester, 'غيّر العنوان أو الموعد أو المبلغ');
    await tap(tester, 'أرجعوا الطلب إليّ');
    expect(find.text('سبب cancel'), findsOneWidget);
    await tap(tester, 'نعم، أرجعوه');
    expect(server.lastTo('POST /shipments/260000001/changes'), containsPair('kind', 'cancel'));
  });

  for (final (name, brightness, scale) in [
    ('نهاراً بخط 130%', Brightness.light, 1.3),
    ('ليلاً', Brightness.dark, 1.0),
  ]) {
    testWidgets('هاتف ضيق $name: كل شاشة تُقرأ وتُضغط', (tester) async {
      await tester.runAsync(loadFonts);
      tester.platformDispatcher
        ..platformBrightnessTestValue = brightness
        ..textScaleFactorTestValue = scale;
      addTearDown(tester.platformDispatcher.clearAllTestValues);
      Json file = pickedUp(
        changes: [change('note', after: 'الباب الأسود', text: 'لم يُقبل', tone: 'bad')],
        ways: {'address': 'owner_code'},
      );
      await open(
        tester,
        FakeServer({
          'GET /me': (_) => me(),
          'GET /shipments': (_) => page([
            shipment(over: {'title': 'العنوان ناقص', 'tone': 'waiting', 'need': 'address'}),
            shipment(
              number: '260000002',
              over: {
                'recipientName': 'سعد علي',
                'title': 'خرجت للتوصيل',
                'tone': 'moving',
                'place': 'courier',
                'courierName': 'حسين علي',
              },
            ),
          ]),
          'GET /shipments/260000001': (_) => file,
        }),
      );
      tester.view.physicalSize = const Size(360, 1800);
      await tester.pumpAndSettle();
      Future<void> check() async {
        await expectLater(tester, meetsGuideline(textContrastGuideline));
        await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        expect(fontsShown(tester), everyElement(startsWith('packages/')));
      }

      await check();
      await tap(tester, 'الطلبات');
      await check();
      await tap(tester, 'مريم حسن');
      expect(find.byTooltip('نسخ العنوان').hitTestable(), findsOneWidget);
      await check();
      await tap(tester, 'ما حدث للطلب');
      await check();
      await back(tester);
      await tap(tester, 'غيّر العنوان أو الموعد أو المبلغ');
      await check();
      for (final change in ['العنوان', 'الموعد']) {
        await tap(tester, change);
        await check();
        await back(tester);
      }
      await back(tester);
      await back(tester);
      file = shipmentFile();
      await tap(tester, 'مريم حسن');
      await tap(tester, 'عدّل الطلب');
      await tap(tester, 'تفاصيل إضافية');
      await check();
    });
  }
}
