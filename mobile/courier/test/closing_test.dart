import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

/// زارها ولم تُسلَّم، وتنتظر المسح أو العودة
Json _visited(String number, String name, {String? needs = 'scan', Json over = const {}}) => stop(
  number,
  name,
  over: {'state': 'visited', 'failureReason': 'no_answer', 'needs': needs, ...over},
);

const _closing = {
  ...{'id': 9, 'cashierName': 'نور', 'shipments': 26, 'owed': 1730000, 'commission': 52000},
  ...{'expected': 1678000, 'counted': 1668000, 'difference': -10000, 'answer': null},
  ...{'canAnswer': true, 'closedAt': null},
};

void main() {
  Future<Phone> openClosing(
    WidgetTester tester,
    Json content, {
    Map<String, Answer> answers = const {},
  }) async {
    final phone = await openDay(tester, content, answers: answers);
    await openClosingScreen(tester);
    return phone;
  }

  testWidgets('يمسح ما يبقى معه، ثم ينتظر الشاهد', (tester) async {
    late final Phone phone;
    phone = await openClosing(
      tester,
      day([_visited('DX-1', 'زهراء محمد')]),
      answers: {
        'POST /courier-app/shown': (_) {
          phone.day = day([
            _visited('DX-1', 'زهراء محمد', needs: null, over: {'isShown': true}),
          ]);
          return {'number': 'DX-1'};
        },
      },
    );
    await tester.tap(find.text('امسح (0 من 1)'));
    await tester.pumpAndSettle();
    phone.label = 'DX-1';
    await tester.tap(find.text('الكاميرا'));
    await tester.pumpAndSettle();
    expect(find.text('زهراء محمد تبقى معك'), findsOneWidget);
    // الملصق ما زال أمام الكاميرا
    await tester.tap(find.text('الكاميرا'));
    await tester.pumpAndSettle();
    expect(phone.countTo('POST /courier-app/shown'), 1);
    await tester.tap(find.text('تم، أكمل إنهاء يومك'));
    await tester.pumpAndSettle();
    expect(find.text('1 تبقى معك'), findsOneWidget);
    expect(find.textContaining('المشرف يعدّها أمامك'), findsOneWidget);
  });

  testWidgets('ما يرفضه السيرفر يظهر سببه تحت الكاميرا', (tester) async {
    final phone = await openClosing(
      tester,
      day([_visited('DX-1', 'زهراء محمد')]),
      answers: {
        'POST /courier-app/shown': (_) =>
            const Refusal(409, 'must_return', 'تعود إلى المخزن: الزيارة الثالثة'),
      },
    );
    await tester.tap(find.text('امسح (0 من 1)'));
    await tester.pumpAndSettle();
    phone.label = 'DX-7';
    await tester.tap(find.text('الكاميرا'));
    await tester.pumpAndSettle();
    expect(find.text('تعود إلى المخزن: الزيارة الثالثة'), findsOneWidget);
    expect(find.text('0 من 1'), findsOneWidget);
  });

  testWidgets('سعر لم يُحسم زيارة، وما وافق عليه التاجر ولم يعد إليه ليس زيارة', (tester) async {
    Json asked(String number, String name, String status) => stop(
      number,
      name,
      over: {
        'askedAmount': {'kind': 'amount', 'amount': 45000, 'status': status, 'dueAt': null},
      },
    );
    final phone = await openClosing(
      tester,
      day([asked('DX-1', 'زهراء محمد', 'approved'), asked('DX-2', 'مروة كريم', 'expired')]),
    );
    expect(find.textContaining('بلا نتيجة اليوم'), findsNothing);
    await press(tester, 'لم نعد بعد الموافقة');
    await press(tester, 'تبقى معي');
    await tester.pump(undoTime + const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(phone.results.map((one) => (one['result'], one['reason'])), [
      ('not_reached', null),
      ('fail_attempt', 'price_difference'),
    ]);
  });

  testWidgets('بلا نتيجة: «لم أصل إلى الاثنتين» تُسجل لكلها، ثم يبدأ المسح بعد وصولها', (
    tester,
  ) async {
    final phone = await openClosing(
      tester,
      day([stop('DX-1', 'زهراء محمد'), stop('DX-2', 'مروة كريم')]),
    );
    expect(find.text('2 بلا نتيجة اليوم'), findsOneWidget);
    expect(find.textContaining('امسح ('), findsNothing);
    await tester.tap(find.text('لم أصل إلى الاثنتين'));
    await tester.pumpAndSettle();
    expect(find.text('2 من نتائجك لم تصل السيرفر بعد'), findsOneWidget);
    phone.day = day([
      _visited('DX-1', 'زهراء محمد'),
      _visited('DX-2', 'مروة كريم', needs: 'return', over: {'returnReason': 'third_visit'}),
    ]);
    await tester.pump(undoTime + const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(phone.results.map((one) => one['result']), ['not_reached', 'not_reached']);
    expect(find.text('امسح (0 من 1)'), findsOneWidget);
    expect(find.text('1 تعود للمخزن'), findsOneWidget);
  });

  testWidgets('لا يجد واحدة: يختارها ويؤكد فتُفتح قضيتها، وتبقى بطاقتها أمامه', (tester) async {
    late final Phone phone;
    phone = await openClosing(
      tester,
      day([_visited('DX-1', 'زهراء محمد')]),
      answers: {
        'POST /shipments/DX-1/operations': (_) {
          phone.day = day(
            [],
            over: {
              'missing': [
                {'number': 'DX-1', 'recipientName': 'زهراء محمد'},
              ],
            },
          );
          return <String, Object?>{};
        },
      },
    );
    await tester.tap(find.text('لا أجد واحدة'));
    await tester.pumpAndSettle();
    // لا تُفتح قضية قبل أن يختار ويؤكد
    await tester.tap(find.text('لم أجدها'));
    await tester.pumpAndSettle();
    expect(phone.countTo('POST /shipments/DX-1/operations'), 0);
    await tester.tap(find.text('زهراء محمد'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('لم أجدها'));
    await tester.pumpAndSettle();
    expect(phone.lastTo('POST /shipments/DX-1/operations')['operation'], 'report_missing');
    expect(find.text('لم تجد شحنة زهراء محمد'), findsOneWidget);
    expect(find.text('لا يبقى معك شيء'), findsOneWidget);
  });

  testWidgets('يرى فرق نقده ويجيب، ثم ينتهي يومه', (tester) async {
    late final Phone phone;
    phone = await openClosing(
      tester,
      day([], state: 'closed', over: {'cashClosing': _closing}),
      answers: {
        'POST /cash-closings/9/answer': (_) {
          phone.day = day(
            [],
            state: 'closed',
            over: {
              'cashClosing': {
                ..._closing,
                ...{'canAnswer': false, 'answer': 'agreed', 'closedAt': '2026-12-26T18:00:00Z'},
              },
            },
          );
          return <String, Object?>{};
        },
      },
    );
    expect(find.text('10,000'), findsOneWidget);
    await tester.tap(find.text('العدّ صحيح، 1,668,000'));
    await tester.pumpAndSettle();
    expect(phone.lastTo('POST /cash-closings/9/answer'), {'answer': 'agreed'});
    expect(find.text('انتهى يومك'), findsOneWidget);
    expect(find.textContaining('لا يُخصم منك شيء'), findsOneWidget);
    expect(find.text('العدّ صحيح، 1,668,000'), findsNothing);
  });

  testWidgets('قبل العدّ يعرف كم يسلّم، ومن لا نقد عليه انتهى يومه', (tester) async {
    final phone = await openClosing(
      tester,
      day([], state: 'closed', over: {'cash': 75000, 'commission': 3000}),
    );
    expect(find.text('72,000'), findsOneWidget);
    expect(find.text('بعد أن تأخذ عمولتك 3,000.'), findsOneWidget);
    phone.day = day([], state: 'closed');
    await tester.pump(const Duration(seconds: 16));
    await tester.pumpAndSettle();
    expect(find.text('انتهى يومك'), findsOneWidget);
  });

  testWidgets('من فتح تطبيقه بعد إنهاء اليوم يعرف أن نقده ما زال عليه', (tester) async {
    await openDay(tester, day([], state: 'closed', over: {'cash': 75000, 'commission': 3000}));
    expect(find.text('72,000 بعد أن تأخذ عمولتك'), findsOneWidget);
    await tester.tap(find.text('سلّم نقدك للمحاسب'));
    await tester.pumpAndSettle();
    expect(find.text('سلّم للمحاسب'), findsOneWidget);
  });
}
