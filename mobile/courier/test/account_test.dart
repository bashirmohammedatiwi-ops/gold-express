import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

void main() {
  Json closing({int id = 7, int difference = 0, String? objectedAt}) => {
    ...{'id': id, 'counted': 412000, 'difference': difference, 'isSettled': false},
    ...{'objectedAt': objectedAt, 'canObject': difference < 0 && objectedAt == null},
  };
  Json past(String day, int delivered, [List<Json> closings = const []]) => {
    ...{'day': day, 'delivered': delivered, 'commission': delivered * 2000},
    ...{'pickupPay': 0, 'closings': closings},
  };

  Future<Phone> openAccount(WidgetTester tester, Map<String, Answer> answers) async {
    final phone = await openDay(
      tester,
      day([], over: {'cash': 435000, 'commission': 18000}),
      answers: answers,
    );
    await tester.tap(find.text('نقدي'));
    await tester.pumpAndSettle();
    return phone;
  }

  testWidgets('كم يسلّم وكم له، وأيامه شهراً بعد شهر', (tester) async {
    await openAccount(tester, {
      'GET /courier-app/days': (query) => query['cursor'] == null
          ? {
              'items': [
                past('2026-12-24', 27, [closing()]),
              ],
              'nextCursor': 202611,
            }
          : {
              'items': [past('2026-11-30', 31)],
              'nextCursor': null,
            },
    });
    expect(find.text('417,000'), findsOneWidget);
    expect(find.text('سلّمت 27'), findsOneWidget);
    expect(find.text('54,000'), findsOneWidget);
    // يوم واحد لا يُقارن بغيره
    expect(find.textContaining('عمولتك في'), findsNothing);
    await press(tester, 'سلّمت 27');
    expect(find.text('سلّمت 412,000، وطابق المطلوب.'), findsOneWidget);
    await press(tester, 'سند العدّ');
    expect(find.text('PDF، للطباعة والإرسال'), findsOneWidget);
    await tester.tapAt(const Offset(10, 10));
    await tester.pumpAndSettle();
    await press(tester, 'عرض الأقدم');
    expect(find.text('سلّمت 31'), findsOneWidget);
    expect(find.text('عرض الأقدم'), findsNothing);
    // مجموع آخر شهر وحده، ولو ظهر الأقدم تحته
    expect(find.text('عمولتك في كانون الأول'), findsOneWidget);
    expect(find.text('54,000'), findsNWidgets(2));
  });

  testWidgets('يعترض على نقص بكلماته، ثم يعرف أنه وصل', (tester) async {
    String? objectedAt;
    final phone = await openAccount(tester, {
      'GET /courier-app/days': (_) => {
        'items': [
          past('2026-12-22', 24, [closing(difference: -5000, objectedAt: objectedAt)]),
        ],
        'nextCursor': null,
      },
      'POST /courier-app/closings/7/objection': (body) {
        if ((body['note'] as String).isEmpty) {
          return const Refusal(422, 'invalid', 'راجع الحقول', {'note': 'اكتب ما حدث'});
        }
        objectedAt = '2026-12-26T07:00:00.000Z';
        return {'ok': true};
      },
    });
    expect(find.text('ناقص 5,000'), findsOneWidget);
    await press(tester, 'سلّمت 24');
    await press(tester, 'أعترض');
    expect(find.textContaining('أقل من المطلوب بـ5,000'), findsOneWidget);
    await press(tester, 'أرسل الاعتراض');
    expect(find.text('اكتب ما حدث'), findsOneWidget);
    await tester.enterText(find.bySemanticsLabel('ماذا حدث؟'), 'سلّمتها كاملة أمام حسن');
    await press(tester, 'أرسل الاعتراض');
    expect(phone.lastTo('POST /courier-app/closings/7/objection'), {
      'note': 'سلّمتها كاملة أمام حسن',
    });
    expect(find.text('وصل اعتراضك. يقرؤه من يقرر قبل أن يقرر.'), findsOneWidget);
    expect(find.text('أعترض'), findsNothing);
  });
}
