import 'dart:typed_data';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

Json upload([Json over = const {}]) => {
  'id': 3,
  'name': 'طلبات اليوم.xlsx',
  'storeId': 1,
  'storeName': 'الكرادة',
  'byName': 'ليان سعد',
  'createdAt': '2026-12-26T07:00:00Z',
  'rows': 5,
  'ready': 3,
  'doubtful': 0,
  'refused': 0,
  'created': 0,
  'headers': ['الهاتف', 'وين', 'حساب'],
  'columns': [
    {'field': 'phone', 'column': 0},
    {'field': 'address', 'column': 1},
    {'field': 'amount', 'column': 2},
  ],
  'missing': <String>[],
  'inThousands': false,
  'asksThousands': false,
  'withoutArea': 0,
  'readyAmount': 135000,
  'readyRows': <Json>[],
  'refusedRows': <Json>[],
  'doubtfulRows': <Json>[],
  ...over,
};
Json row(int line, String text) => {
  'line': line,
  'name': 'مريم',
  'phone': '07705550121',
  'text': text,
  'values': <Json>[],
};

void main() {
  setUp(startEmptyPhone);

  /// يصل صفحة ملف بعد رفعه من «شحنة جديدة»
  Future<void> send(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    server.files.add((name: 'طلبات اليوم.xlsx', bytes: Uint8List.fromList([1, 2])));
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.tap(find.byType(BarDiamond));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('عندي ملف Excel'));
    await tester.tap(find.text('عندي ملف Excel'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('الكرادة'));
    await tester.tap(find.text('الكرادة'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('اختر الملف'));
    await tester.pumpAndSettle();
  }

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.pumpAndSettle();
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  FakeServer serverWith(Json Function() now, [Map<String, Answer> more = const {}]) => FakeServer({
    'GET /me': (_) => me(),
    'GET /shipment-uploads': (_) => <Json>[],
    'POST /shipment-uploads': (_) => now(),
    'GET /shipment-uploads/3': (_) => now(),
    ...more,
  });

  testWidgets('يرفع الملف لمتجره، والجاهز يُنشأ دفعة بعد دفعة', (tester) async {
    var created = 0;
    final server = serverWith(
      () => upload({
        'ready': 3 - created,
        'created': created,
        'refused': 2,
        'refusedRows': [row(4, 'المبلغ فارغ. اكتب 0 إذا كانت مدفوعة')],
      }),
      {
        'POST /shipment-uploads/3/create': (_) => {'created': ++created, 'left': 3 - created},
      },
    );
    await send(tester, server);
    expect(server.queries['POST /shipment-uploads'], {'name': 'طلبات اليوم.xlsx', 'store': '1'});
    expect(find.text('جاهزة: 3 من 5'), findsOneWidget);
    expect(find.text('السطر 4'), findsOneWidget);
    expect(find.text('و1 غيرها'), findsOneWidget);
    expect(find.byTooltip('تنزيل'), findsOneWidget);

    await tap(tester, 'أنشئ الجاهزة: 3');
    expect(created, 3);
    expect(find.text('أُنشئت: 3'), findsOneWidget);
    expect(find.text('اطبعها واطلب المندوب'), findsOneWidget);
  });

  testWidgets('انقطع في الوسط: يقول ما حدث، ويكمل من حيث وقف', (tester) async {
    var created = 0;
    var isDown = false;
    final server = serverWith(() => upload({'ready': 3 - created, 'created': created}), {
      'POST /shipment-uploads/3/create': (_) {
        if (created == 1 && !isDown) {
          isDown = true;
          return const Refusal(503, 'busy', 'السيرفر مشغول');
        }
        return {'created': ++created, 'left': 3 - created};
      },
    });
    await send(tester, server);
    await tap(tester, 'أنشئ الجاهزة: 3');
    expect(find.text('السيرفر مشغول'), findsOneWidget);
    expect(find.text('أُنشئت: 1'), findsOneWidget);
    await tap(tester, 'أكمل الباقي: 2');
    expect(created, 3);
  });

  testWidgets('عمود لم نعرفه يختاره من أعمدة ملفه', (tester) async {
    var isChosen = false;
    final server = serverWith(
      () => isChosen
          ? upload()
          : upload({
              'ready': 0,
              'missing': ['amount'],
              'columns': [
                {'field': 'phone', 'column': 0},
                {'field': 'address', 'column': 1},
              ],
            }),
      {
        'PUT /shipment-uploads/3/columns': (_) {
          isChosen = true;
          return upload();
        },
      },
    );
    await send(tester, server);
    expect(find.textContaining('أنشئ'), findsNothing);
    await tap(tester, 'اختر عموده');
    await tap(tester, 'حساب');
    expect(server.lastTo('PUT /shipment-uploads/3/columns'), {
      'columns': [
        {'field': 'phone', 'column': 0},
        {'field': 'address', 'column': 1},
        {'field': 'amount', 'column': 2},
      ],
      'inThousands': false,
    });
    expect(find.text('أنشئ الجاهزة: 3'), findsOneWidget);
  });

  testWidgets('المكررة لا تُنشأ حتى يقول نعم', (tester) async {
    final server = serverWith(
      () => upload({
        'ready': 3,
        'doubtful': 2,
        'doubtfulRows': [row(5, 'الهاتف والمبلغ نفسهما في السطر 2')],
      }),
      {
        'POST /shipment-uploads/3/create': (body) => {
          'created': 5,
          'left': body['withDoubtful'] == true ? 1 : 0,
        },
      },
    );
    await send(tester, server);
    expect(find.text('أنشئ الجاهزة: 3'), findsOneWidget);
    await tap(tester, 'أنشئ المكررة أيضاً: 2');
    await tap(tester, 'أنشئ الجاهزة: 5');
    // وافق مرة على ما رآه، والطلب الثاني يكمل الباقي وحده
    expect(server.allTo('POST /shipment-uploads/3/create'), [
      {'withDoubtful': true},
      {'withDoubtful': false},
    ]);
  });

  testWidgets('المبالغ بالألف سؤال واحد للملف كله', (tester) async {
    final server = serverWith(() => upload({'ready': 0, 'refused': 5, 'asksThousands': true}), {
      'PUT /shipment-uploads/3/columns': (_) => upload(),
    });
    await send(tester, server);
    await tap(tester, 'المبالغ مكتوبة بالألف');
    expect(server.lastTo('PUT /shipment-uploads/3/columns')['inThousands'], isTrue);
  });

  testWidgets('ملف لا يُقرأ يعود برسالته', (tester) async {
    final server = serverWith(upload, {
      'POST /shipment-uploads': (_) =>
          const Refusal(422, 'invalid', 'الملف فارغ', {'file': 'الملف فارغ'}),
    });
    await send(tester, server);
    expect(find.text('الملف فارغ'), findsOneWidget);
  });
}
