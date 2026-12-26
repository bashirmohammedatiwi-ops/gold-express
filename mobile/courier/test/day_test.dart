import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

const _change = {
  ...{'id': 7, 'kind': 'address', 'before': 'البيت الثالث', 'after': 'البيت الخامس'},
  'dueAt': null,
};

void main() {
  final two = [stop('DX-1', 'زهراء محمد'), stop('DX-2', 'مروة كريم', amount: 25000)];

  Future<void> passUndoTime(WidgetTester tester) async {
    await tester.pump(undoTime + const Duration(seconds: 1));
    await tester.pumpAndSettle();
  }

  testWidgets('موافقة الصباح بالعدد والمبلغ اللذين رآهما', (tester) async {
    late final Phone phone;
    phone = await openDay(
      tester,
      day(
        [
          {...two.first, 'state': 'offered'},
          {...two.last, 'state': 'offered', 'isFromBefore': true},
        ],
        state: 'not_started',
        over: {
          'offer': {'fresh': 1, 'kept': 1, 'amount': 75000},
        },
      ),
      answers: {
        'POST /couriers/$courierId/day/accept': (_) {
          phone.day = day(two);
          return <String, Object?>{};
        },
      },
    );
    expect(find.text('1 جديدة، و1 باقية معك'), findsOneWidget);
    await tester.tap(find.text('موافق على 2'));
    await tester.pumpAndSettle();
    expect(phone.lastTo('POST /couriers/$courierId/day/accept'), {'count': 2, 'amount': 75000});
    expect(find.text('التالي: زهراء محمد'), findsOneWidget);
  });

  testWidgets('تغير عنوان قبل الدوام: يجيب عنه، ثم يوافق', (tester) async {
    final changed = {
      ...two.first,
      'state': 'offered',
      'changes': [_change],
    };
    late final Phone phone;
    phone = await openDay(
      tester,
      day(
        [changed],
        state: 'not_started',
        over: {
          'offer': {'fresh': 1, 'kept': 0, 'amount': 50000},
        },
      ),
      answers: {
        'POST /changes/7/answer': (_) {
          phone.day = {
            ...phone.day,
            'stops': [
              {...changed, 'changes': <Json>[]},
            ],
          };
          return <String, Object?>{};
        },
      },
    );
    expect(find.text('أجب عن التغيير أولاً'), findsOneWidget);
    await tester.tap(find.text('شاهدته'));
    await tester.pumpAndSettle();
    expect(phone.lastTo('POST /changes/7/answer')['trouble'], null);
    expect(find.text('موافق على 1'), findsOneWidget);
  });

  testWidgets('تغيير لم يره: يهتز هاتفه مرة ويفتحه الشريط، والشحنة ليست معه', (tester) async {
    final buzzes = <Object?>[];
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (
      call,
    ) async {
      if (call.method == 'HapticFeedback.vibrate') buzzes.add(call.arguments);
      return null;
    });
    Json due(int minute) => {
      ...two.last,
      'changes': [
        {..._change, 'dueAt': '2026-12-26T07:${minute.toString().padLeft(2, '0')}:00.000Z'},
      ],
    };
    late final Phone phone;
    phone = await openDay(
      tester,
      day([two.first, due(6)]),
      answers: {
        'POST /changes/7/answer': (_) {
          phone.day = day([two.first]);
          return <String, Object?>{};
        },
      },
    );
    expect(find.text('افتحه'), findsNothing);
    expect(buzzes, isEmpty);
    phone.day = day([two.first, due(5)]);
    await tester.pump(const Duration(minutes: 2));
    await tester.pumpAndSettle();
    expect(find.text('تغيير لم تجب عنه، مروة كريم'), findsOneWidget);
    expect(buzzes, hasLength(1));
    await tester.tap(find.text('افتحه'));
    await tester.pumpAndSettle();
    await press(tester, 'تعذر');
    await press(tester, 'الشحنة ليست معي');
    expect(phone.lastTo('POST /changes/7/answer')['trouble'], 'not_with_me');
    expect(find.text('افتحه'), findsNothing);
  });

  testWidgets('التسليم: التالي يُفتح وحده، والنقد يزيد، ولا يُرسل قبل انتهاء المهلة', (
    tester,
  ) async {
    final phone = await openDay(tester, day(two));
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'استلمت 50,000');
    expect(find.text('مروة كريم'), findsOneWidget);
    expect(find.text('استلمت 50,000، زهراء محمد'), findsOneWidget);
    expect(phone.results, isEmpty);
    phone.day = day([two.last], over: {'delivered': 1, 'cash': 50000});
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('result', 'deliver'));
    expect(phone.results.single, containsPair('collected', 50000));
    expect(phone.results.single, containsPair('knownAt', '2026-12-26T07:00:00.000Z'));
    expect(find.text('تراجع'), findsNothing);
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('سُلّمت 1، لم تُسلَّم 0'), findsOneWidget);
    expect(find.text('50,000'), findsOneWidget);
  });

  testWidgets('مع كل نتيجة مكانها، ومن أغلق الموقع يسجل ويعرف ما ينقصه', (tester) async {
    final phone = await openDay(tester, day(two));
    expect(find.text('الموقع مغلق في هاتفك'), findsNothing);
    phone.here = (lat: 32.0, lng: 44.3);
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'استلمت 50,000');
    await passUndoTime(tester);
    expect(phone.results.single, allOf(containsPair('lat', 32.0), containsPair('lng', 44.3)));
    phone
      ..here = null
      ..isLocationBlocked = true;
    await press(tester, 'استلمت 25,000');
    await passUndoTime(tester);
    expect(phone.results.last, isNot(contains('lat')));
    await tester.tap(find.byTooltip('رجوع'));
    await tester.pumpAndSettle();
    expect(find.text('الموقع مغلق في هاتفك'), findsOneWidget);
  });

  testWidgets('ضغطة سريعة على زر ظهر الآن لا تسجل شيئاً', (tester) async {
    final phone = await openDay(tester, day(two));
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'استلمت 50,000');
    await tester.tap(find.text('استلمت 25,000'));
    await passUndoTime(tester);
    expect(phone.results.map((one) => one['number']), ['DX-1']);
  });

  testWidgets('تراجع: ترجع إلى شاشتها ولا يصل السيرفر شيء', (tester) async {
    final phone = await openDay(tester, day(two));
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'استلمت 50,000');
    await tester.tap(find.text('تراجع'));
    await tester.pumpAndSettle();
    expect(find.text('استلمت 50,000'), findsOneWidget);
    expect(find.text('بقيت 2'), findsOneWidget);
    await passUndoTime(tester);
    expect(phone.results, isEmpty);
  });

  testWidgets('بلا إنترنت: يعمل كالعادة، وما سجله يصل كله عند رجوعه', (tester) async {
    final phone = await openDay(tester, day(two));
    phone.isOffline = true;
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'استلمت 50,000');
    await press(tester, 'لم تُسلَّم');
    await press(tester, 'لا يرد أو غير موجود');
    await press(tester, 'لا يرد');
    await passUndoTime(tester);
    expect(find.text('انتهت قائمتك'), findsOneWidget);
    expect(find.text('بلا إنترنت. 2 محفوظة في هاتفك، وتُرسل وحدها'), findsOneWidget);
    phone.isOffline = false;
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(phone.results.map((one) => one['result']), ['deliver', 'fail_attempt']);
    expect(phone.results.last['reason'], 'no_answer');
    expect(find.textContaining('بلا إنترنت'), findsNothing);
  });

  testWidgets('فُتح التطبيق بلا إنترنت: قائمته كما تركها', (tester) async {
    final phone = Phone()..isOffline = true;
    await phone.store.keepAccount(courierId, me());
    await phone.store.keepDay(courierId, day(two));
    await tester.pumpWidget(phone.app);
    await tester.pumpAndSettle();
    expect(find.text('التالي: زهراء محمد'), findsOneWidget);
    expect(find.text('بلا إنترنت. أكمل عملك كالعادة'), findsOneWidget);
  });

  testWidgets('يريد موعداً: الأيام المسموحة فقط', (tester) async {
    final phone = await openDay(tester, day(two));
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'لم تُسلَّم');
    await press(tester, 'يريد موعداً');
    expect(find.text('غداً، الأحد'), findsOneWidget);
    expect(find.text('الاثنين'), findsOneWidget);
    expect(find.text('الأربعاء'), findsNothing);
    await press(tester, 'الثلاثاء');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('postponedTo', '2026-12-29'));
  });

  testWidgets('تالفة: لا تُسجل قبل صورها الثلاث', (tester) async {
    final phone = await openDay(tester, day(two));
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'شيء مختلف');
    await press(tester, 'تالفة أو ناقصة');
    for (final shot in FailureReason.damagedOrMissing.shots) {
      expect(find.text('سجّلها وأكمل غيرها'), findsNothing);
      await press(tester, 'صوّر ${shot.label}');
    }
    await tester.enterText(find.byType(TextField), 'العلبة مكسورة');
    await tester.pumpAndSettle();
    await press(tester, 'سجّلها وأكمل غيرها');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('reason', 'damaged_or_missing'));
    expect(phone.results.single, containsPair('note', 'العلبة مكسورة'));
    expect(phone.results.single['photos'], hasLength(3));
  });

  testWidgets('سعر آخر: يصل التاجر، وتنتظر الشحنة فوق القائمة', (tester) async {
    late final Phone phone;
    phone = await openDay(
      tester,
      day(two),
      answers: {
        'POST /shipments/DX-1/amounts': (body) {
          phone.day = day([
            {
              ...two.first,
              'askedAmount': {
                'kind': 'amount',
                'amount': 45000,
                'status': 'waiting',
                'dueAt': null,
              },
            },
            two.last,
          ]);
          return <String, Object?>{};
        },
      },
    );
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'شيء مختلف');
    await press(tester, 'يريد سعراً آخر');
    await press(tester, 'لا يملك المبلغ');
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    expect(phone.lastTo('POST /shipments/DX-1/amounts'), containsPair('amount', 45000));
    expect(find.text('ننتظر رد أزياء ليان'), findsOneWidget);
    expect(find.text('التالي: مروة كريم'), findsOneWidget);
  });

  testWidgets('بلا إنترنت: يأخذ رمز الموافقة من الفرع، فيقبض المبلغ الجديد ويرسل الرمز معه', (
    tester,
  ) async {
    final phone = await openDay(tester, day(two));
    phone.isOffline = true;
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'شيء مختلف');
    await press(tester, 'يريد سعراً آخر');
    await press(tester, 'لا يملك المبلغ');
    expect(find.text('رمز الموافقة من الفرع'), findsNothing);
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    final code = find.byType(TextField).first;
    await tester.ensureVisible(code);
    await tester.enterText(code, '000000');
    await tester.pumpAndSettle();
    expect(find.text('ليس لهذا الطلب. تأكد معهم من الرمز والمبلغ'), findsOneWidget);
    await tester.enterText(code, '791903');
    await tester.pumpAndSettle();
    expect(find.text('وافق التاجر على 45,000'), findsOneWidget);
    await press(tester, 'استلمت 45,000');
    phone.isOffline = false;
    await passUndoTime(tester);
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(phone.results.single, containsPair('collected', 45000));
    expect(phone.results.single, containsPair('approvalCode', '791903'));
  });

  testWidgets('يأخذ قسماً: يُسأل التاجر، ثم يرى المندوب ما يستلمه مع النقد', (tester) async {
    late final Phone phone;
    phone = await openDay(
      tester,
      day(two),
      answers: {
        'POST /shipments/DX-1/amounts': (_) {
          phone.day = day([
            {...two.first, 'codAmount': 30000, 'back': 'قطعتان: قميص وحذاء'},
            two.last,
          ]);
          return <String, Object?>{};
        },
        'POST /shipments/DX-1/amounts/whole': (_) {
          phone.day = day(two);
          return <String, Object?>{};
        },
      },
    );
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'شيء مختلف');
    await press(tester, 'أخذ قسماً منها');
    await tester.enterText(find.byType(TextField).first, 'قميص وحذاء');
    await tester.tap(find.byTooltip('زد قطعة'));
    await tester.enterText(find.byType(TextField).last, '30000');
    await tester.pumpAndSettle();
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    final sent = phone.lastTo('POST /shipments/DX-1/amounts');
    expect(sent, containsPair('amount', 30000));
    expect(sent['back'], {'kind': 'partial', 'pieces': 2, 'what': 'قميص وحذاء'});

    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    expect(find.text('قطعتان: قميص وحذاء'), findsOneWidget);
    expect(find.text('استلمت 30,000'), findsOneWidget);
    await press(tester, 'غيّر رأيه وأخذها كلها');
    expect(find.text('قطعتان: قميص وحذاء'), findsNothing);
    expect(find.text('استلمت 50,000'), findsOneWidget);
  });

  testWidgets('ما لم يُقبل: يسجله من جديد، أو يعرف أنه عند المشرف', (tester) async {
    final phone = await openDay(
      tester,
      day(two),
      answers: {
        'POST /courier-app/results': (body) => [
          for (final one in (body['results'] as List).cast<Json>())
            {
              'requestId': one['requestId'],
              'outcome': one['number'] == 'DX-1' ? 'supervisor' : 'again',
              'message': 'خرجت من عهدتك',
            },
        ],
      },
    );
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    await press(tester, 'استلمت 50,000');
    await press(tester, 'استلمت 25,000');
    await passUndoTime(tester);
    expect(find.text('نتيجة زهراء محمد عند المشرف'), findsOneWidget);
    expect(find.text('سجّل مروة كريم من جديد'), findsOneWidget);
    expect(find.text('التالي: مروة كريم'), findsOneWidget);
    await press(tester, 'عرفت');
    expect(find.text('نتيجة زهراء محمد عند المشرف'), findsNothing);
    expect(phone.results, hasLength(2));
  });

  testWidgets('نتيجة لا يفهمها السيرفر لا توقف ما بعدها', (tester) async {
    final phone = await openDay(
      tester,
      day(two),
      answers: {
        'POST /courier-app/results': (body) {
          final sent = (body['results'] as List).cast<Json>();
          return sent.any((one) => one['number'] == 'DX-1')
              ? const Refusal(422, 'invalid', 'راجع الحقول')
              : [
                  {'requestId': sent.single['requestId'], 'outcome': 'saved', 'message': null},
                ];
        },
      },
    );
    await tester.tap(find.text('التالي: زهراء محمد'));
    await tester.pumpAndSettle();
    phone.isOffline = true;
    await press(tester, 'استلمت 50,000');
    await press(tester, 'استلمت 25,000');
    phone.day = day([two.first]);
    phone.isOffline = false;
    await passUndoTime(tester);
    expect(find.text('سجّل زهراء محمد من جديد'), findsOneWidget);
    expect(find.text('التالي: زهراء محمد'), findsOneWidget);
  });
}
