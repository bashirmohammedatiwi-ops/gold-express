import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 2000)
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

  Future<void> read(WidgetTester tester, FakeServer server, String code) async {
    server.label = code;
    await tap(tester, 'أمام الكاميرا');
  }

  TakenPhoto photo() => TakenPhoto(pixel, takenAt: DateTime.utc(2026, 12, 27, 9));
  Json packer() => me(job: 'packing', powers: const []);

  testWidgets('يمسح شحنة في يده فتُفتح، ورقم على شحنتين يُسأل أيهما', (tester) async {
    var found = <Json>[];
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments': (_) => {'items': found, 'nextCursor': null},
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    await tap(tester, 'شحناتي');
    await tester.tap(find.byTooltip('امسح شحنة'));
    await tester.pumpAndSettle();

    await read(tester, server, '999');
    expect(server.queries['GET /shipments'], {'code': '999'});
    expect(find.text('لا توجد لك شحنة بهذا الرقم'), findsOneWidget);

    found = [
      shipment(),
      shipment(number: '260000002', over: {'recipientName': 'سجى عادل'}),
    ];
    await read(tester, server, '77100');
    expect(find.text('أيها أمامك؟'), findsOneWidget);
    found = [shipment()];
    await tap(tester, 'مريم حسن');
    expect(server.queries['GET /shipments'], {'code': '260000001'});
    expect(find.text('أمام الكاميرا'), findsOneWidget, reason: 'ورقة فوق الكاميرا');
    await tap(tester, 'افتحها');
    expect(find.byTooltip('أرسل الحالة للزبون'), findsOneWidget);
    // يعود إلى قائمته، لا إلى كاميرا مفتوحة
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('أمام الكاميرا'), findsNothing);
  });

  testWidgets('من رفض الكاميرا يكتب الرقم بيده', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments': (_) => {
        'items': [shipment()],
        'nextCursor': null,
      },
      'GET /shipments/260000001': (_) => shipmentFile(),
    });
    await open(tester, server);
    await tap(tester, 'شحناتي');
    await tester.tap(find.byTooltip('امسح شحنة'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('الملصق لا يُقرأ؟ اكتب رقمه'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, '260000001');
    await tap(tester, 'تم');
    expect(server.queries['GET /shipments'], {'code': '260000001'});
    expect(find.text('أمام الكاميرا'), findsOneWidget, reason: 'ورقة فوق الكاميرا');
    await tap(tester, 'افتحها');
    expect(find.byTooltip('أرسل الحالة للزبون'), findsOneWidget);
  });

  testWidgets('يعدّ الجاهز ويصوّر منه، ويعرف باسمه ما لم يمسحه', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(places: [place(ready: 2)]),
      'GET /ready-parcels': (_) => [
        parcel('1', 'نور كاظم', reference: 'INV7'),
        parcel('2', 'سجى عادل', pieces: 3),
      ],
      'POST /shipments/2/photos': (_) => {
        ...{'id': 5, 'takenAt': null, 'sentAt': '2026-12-27T09:00:00Z'},
      },
    });
    await open(tester, server);
    await tap(tester, 'جاهزة للاستلام: 2، جهّزها');
    await tap(tester, 'عدّها بالكاميرا');
    expect(server.queries['GET /ready-parcels'], {'storeId': '1'});
    expect(find.text('من 2'), findsOneWidget);
    expect(find.text('اطلب المندوب'), findsNothing);

    await read(tester, server, '٢');
    expect(find.text('مُسح: سجى عادل. قطعه 3، تأكد أنها كلها أمامك.'), findsOneWidget);
    await tap(tester, 'لم تُمسح (1)');
    expect(find.text('نور كاظم'), findsOneWidget);
    // يبقى الملصق أمامها وهو يصوّره، فلا يُقال له إنه مسحه
    for (var second = 0; second < 6; second += 2) {
      await read(tester, server, '٢');
      await tester.pump(const Duration(seconds: 2));
    }
    expect(find.textContaining('مسحته من قبل'), findsNothing);
    server.camera.add(photo());
    await tap(tester, 'صوّر طرد سجى عادل');
    expect(server.lastTo('POST /shipments/2/photos')['bytes'], pixel);
    expect(server.queries['POST /shipments/2/photos'], {'takenAt': '2026-12-27T09:00:00.000Z'});
    expect(find.bySemanticsLabel('صورة طرد سجى عادل'), findsOneWidget);

    await read(tester, server, '404');
    expect(find.text('ليس من الطرود التي تعدّها الآن'), findsOneWidget);
    await read(tester, server, 'inv 7');
    expect(find.text('عددتها كلها'), findsOneWidget);
    expect(find.text('أمام الكاميرا'), findsNothing);
    await tap(tester, 'اطلب المندوب');
    expect(find.text('جاهزة للمندوب'), findsOneWidget);
  });

  testWidgets('وصل واحد على طردين: يُسأل أيهما، ثم يبقى الثاني وحده', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(places: [place(ready: 2)]),
      'GET /ready-parcels': (_) => [
        parcel('1', 'نور كاظم', reference: '88'),
        parcel('2', 'سجى عادل', reference: '88'),
      ],
    });
    await open(tester, server);
    await tap(tester, 'جاهزة للاستلام: 2، جهّزها');
    await tap(tester, 'عدّها بالكاميرا');
    await read(tester, server, '88');
    await tap(tester, 'سجى عادل');
    expect(find.text('مُسح: سجى عادل'), findsOneWidget);
    await read(tester, server, '2');
    expect(find.text('مسحته من قبل: سجى عادل'), findsOneWidget);
    await read(tester, server, '88');
    expect(find.text('عددتها كلها'), findsOneWidget);
  });

  Json file(String kind) => {
    ...handoverRow(kind: kind),
    'items': [handoverItem('1', 'نور كاظم'), handoverItem('2', 'سجى عادل')],
    'left': <Json>[],
  };

  testWidgets('الرواجع: ما لم تجده الكاميرا يُسجل أنه لم يصله', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(confirms: [handoverRow(kind: 'return')]),
      'GET /handovers/9': (_) => file('return'),
      'POST /handovers/9/answer': (_) => handoverRow(kind: 'return'),
    });
    await open(tester, server);
    await tap(tester, 'رواجع: 2، استلمها');
    await tap(tester, 'عدّها بالكاميرا');
    await read(tester, server, '1');
    await tap(tester, 'لم أجد الباقي: 1');
    expect(find.text('لم أستلمها'), findsOneWidget);
    await tap(tester, 'استلمت 1 سليمة، و1 فيها مشكلة');
    expect(server.lastTo('POST /handovers/9/answer')['flaws'], [
      {'number': '2', 'flaw': 'not_received', 'note': null},
    ]);
  });

  testWidgets('تالفة كتبها بيده ولا يُقرأ ملصقها تبقى تالفة بعد العدّ', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(confirms: [handoverRow(kind: 'return')]),
      'GET /handovers/9': (_) => file('return'),
      'POST /handovers/9/answer': (_) => handoverRow(kind: 'return'),
    });
    await open(tester, server);
    await tap(tester, 'رواجع: 2، استلمها');
    await tap(tester, 'سجى عادل');
    await tap(tester, 'تالفة');
    await tester.enterText(find.byType(TextField), 'الملصق مبلل');
    await tester.pumpAndSettle();
    await tap(tester, 'سجّل المشكلة');
    await tap(tester, 'عدّها بالكاميرا');
    await read(tester, server, '1');
    await tap(tester, 'لم أجد الباقي: 1');
    await tap(tester, 'استلمت 1 سليمة، و1 فيها مشكلة');
    expect(server.lastTo('POST /handovers/9/answer')['flaws'], [
      {'number': '2', 'flaw': 'damaged', 'note': 'الملصق مبلل'},
    ]);
  });

  testWidgets('عنده أكثر مما يُعدّ مرة واحدة: لا يُقال له إنه عدّها كلها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(places: [place(ready: 1200)]),
      'GET /ready-parcels': (_) => [parcel('1', 'نور كاظم')],
    });
    await open(tester, server);
    await tap(tester, 'جاهزة للاستلام: 1,200، جهّزها');
    await tap(tester, 'عدّها بالكاميرا');
    await read(tester, server, '1');
    expect(find.textContaining('بقيت 1,199 لا تظهر هنا'), findsOneWidget);
    expect(find.textContaining('عددتها كلها'), findsNothing);
  });

  testWidgets('ما أخذه المندوب: يرى ما لم تجده الكاميرا قبل أن يؤكد', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => packer(),
      'GET /handover-work': (_) => handoverWork(confirms: [handoverRow()]),
      'GET /handovers/8': (_) => file('pickup'),
    });
    await open(tester, server);
    await tap(tester, 'المندوب وصل، أكد العدد');
    await tap(tester, 'عدّها بالكاميرا');
    await read(tester, server, '2');
    await tap(tester, 'لم أجد الباقي: 1');
    expect(find.text('لم تمسح: 1'), findsOneWidget);
    expect(find.text('نور كاظم'), findsNWidgets(2), reason: 'في التنبيه، وبين ما مسحه');
    expect(find.byType(SlideToConfirm), findsOneWidget);
  });

  testWidgets('صورة الطرد مع حركات الشحنة: اختيارية، وتُعاد إذا انقطع الاتصال', (tester) async {
    var photos = <Json>[];
    var isOffline = true;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments': (_) => {
        'items': [shipment()],
        'nextCursor': null,
      },
      'GET /shipments/260000001': (_) =>
          shipmentFile(over: {'photos': photos, 'mayPhoto': photos.isEmpty}),
      'GET /photos/5': (_) => pixel,
      'POST /shipments/260000001/photos': (_) {
        if (isOffline) throw http.ClientException('no network');
        final saved = {'id': 5, 'takenAt': null, 'sentAt': '2026-12-27T09:00:00Z'};
        photos = [saved];
        return saved;
      },
    });
    await open(tester, server);
    await tap(tester, 'شحناتي');
    await tap(tester, 'مريم حسن');
    await tap(tester, 'الحركات والرقم وصورة الطرد');
    server.camera.add(photo());
    await tap(tester, 'صوّر الطرد');
    isOffline = false;
    await tap(tester, 'أعد إرسال الصورة');
    expect(server.allTo('POST /shipments/260000001/photos'), hasLength(2));
    expect(find.text('صورته قبل التسليم لنا'), findsOneWidget);
    expect(find.byType(PhotoStrip), findsOneWidget);
    expect(find.text('أضف صورة'), findsNothing);
  });
}
