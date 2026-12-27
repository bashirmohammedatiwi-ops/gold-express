import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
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
    for (final (count, label) in const [('2', 'شحنة'), ('1', 'جديدة'), ('1', 'باقية معك')]) {
      expect(find.bySemanticsLabel(RegExp('$count\\s+$label')), findsOneWidget);
    }
    expect(find.text('75,000'), findsOneWidget);
    await slide(tester, 'معي شحنتان');
    expect(phone.lastTo('POST /couriers/$courierId/day/accept'), {'count': 2, 'amount': 75000});
    expect(find.text('زهراء محمد'), findsOneWidget);
    expect(find.text('ثم مروة كريم، قرب جامع السلام'), findsOneWidget);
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
    await tester.drag(find.text('أجب عن التغيير أولاً'), const Offset(-700, 0));
    await tester.pumpAndSettle();
    expect(phone.countTo('POST /couriers/$courierId/day/accept'), 0);
    await tester.tap(find.text('شاهدته'));
    await tester.pumpAndSettle();
    expect(phone.lastTo('POST /changes/7/answer')['trouble'], null);
    expect(find.text('اسحب: معي شحنة واحدة'), findsOneWidget);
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
    // لا يعمل على القديم قبل أن يجيب
    expect(find.text('خذ من الزبون'), findsNothing);
    await press(tester, 'تعذر عليّ');
    await press(tester, 'الشحنة ليست معي');
    expect(phone.countTo('POST /changes/7/answer'), 0);
    await press(tester, 'أرسل للمتابعة');
    expect(phone.lastTo('POST /changes/7/answer')['trouble'], 'not_with_me');
    expect(find.text('افتحه'), findsNothing);
  });

  testWidgets('التسليم: التالي يُفتح وحده، والنقد يزيد، ولا يُرسل قبل انتهاء المهلة', (
    tester,
  ) async {
    final phone = await openDay(tester, day(two));
    await slide(tester, 'استلمت 50,000');
    expect(find.text('مروة كريم'), findsOneWidget);
    expect(find.text('استلمت 50,000، زهراء محمد'), findsOneWidget);
    expect(phone.results, isEmpty);
    phone.day = day([two.last], over: {'delivered': 1, 'cash': 50000});
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('result', 'deliver'));
    expect(phone.results.single, containsPair('collected', 50000));
    expect(phone.results.single, containsPair('knownAt', '2026-12-26T07:00:00.000Z'));
    expect(find.text('تراجع'), findsNothing);
    expect(find.text('سلّمت 1، ولم تُسلَّم 0'), findsOneWidget);
    // الزبون يرى الشاشة: لا يظهر نقده إلا بضغطة، ثم يختفي وحده
    expect(find.text('50,000'), findsNothing);
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.text('معك نقداً'));
    await tester.pump();
    expect(find.text('50,000'), findsOneWidget);
    await tester.pump(const Duration(seconds: 6));
    expect(find.text('50,000'), findsNothing);
  });

  testWidgets('مع كل نتيجة مكانها، ومن أغلق الموقع يسجل ويعرف ما ينقصه', (tester) async {
    final phone = await openDay(tester, day(two));
    expect(find.text('الموقع مغلق في هاتفك'), findsNothing);
    phone.here = (lat: 32.0, lng: 44.3);
    await slide(tester, 'استلمت 50,000');
    await passUndoTime(tester);
    expect(phone.results.single, allOf(containsPair('lat', 32.0), containsPair('lng', 44.3)));
    phone
      ..here = null
      ..isLocationBlocked = true;
    await slide(tester, 'استلمت 25,000');
    await passUndoTime(tester);
    expect(phone.results.last, isNot(contains('lat')));
    expect(find.text('الموقع مغلق في هاتفك'), findsOneWidget);
  });

  testWidgets('ضغطة سريعة على زر ظهر الآن لا تسجل شيئاً', (tester) async {
    final phone = await openDay(tester, day(two));
    await slide(tester, 'استلمت 50,000', settles: false);
    // لمسة تتخطى لمحة التسليم، ثم سحبة قبل أن تمضي ثانية
    await tester.tap(find.text('سلّمت زهراء محمد'));
    await tester.pump();
    await slide(tester, 'استلمت 25,000', waits: false);
    await passUndoTime(tester);
    expect(phone.results.map((one) => one['number']), ['DX-1']);
  });

  testWidgets('تراجع: ترجع إلى شاشتها ولا يصل السيرفر شيء', (tester) async {
    final phone = await openDay(tester, day(two));
    await slide(tester, 'استلمت 50,000');
    await tester.tap(find.text('تراجع'));
    await tester.pumpAndSettle();
    expect(find.text('اسحب: استلمت 50,000'), findsOneWidget);
    expect(find.text('بقي 2 من 2'), findsOneWidget);
    await passUndoTime(tester);
    expect(phone.results, isEmpty);
  });

  testWidgets('بلا إنترنت: يعمل كالعادة، وما سجله يصل كله عند رجوعه', (tester) async {
    final phone = await openDay(tester, day(two));
    phone.isOffline = true;
    await slide(tester, 'استلمت 50,000');
    await press(tester, 'لم تُسلَّم');
    await press(tester, 'لا يرد أو غير موجود');
    await press(tester, 'لا يرد');
    expect(find.text('سلّمت 1، ولم تُسلَّم 0'), findsNothing);
    await press(tester, 'سجّلها، والتالي');
    await passUndoTime(tester);
    expect(find.text('انتهى دربك'), findsOneWidget);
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
    expect(find.text('زهراء محمد'), findsOneWidget);
    expect(find.text('بلا إنترنت. أكمل عملك كالعادة'), findsOneWidget);
  });

  testWidgets('يريد موعداً: الأيام المسموحة فقط', (tester) async {
    final phone = await openDay(tester, day(two));
    await press(tester, 'لم تُسلَّم');
    await press(tester, 'يريد موعداً');
    expect(find.text('غداً، الأحد'), findsOneWidget);
    expect(find.text('الاثنين'), findsOneWidget);
    expect(find.text('الأربعاء'), findsNothing);
    await press(tester, 'الثلاثاء');
    await press(tester, 'سجّلها، والتالي');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('postponedTo', '2026-12-29'));
  });

  testWidgets('تالفة: لا تُسجل قبل صورها الثلاث', (tester) async {
    final phone = await openDay(tester, day(two));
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
    await press(tester, 'شيء مختلف');
    await press(tester, 'يريد سعراً آخر');
    await press(tester, 'لا يملك المبلغ');
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    expect(phone.lastTo('POST /shipments/DX-1/amounts'), containsPair('amount', 45000));
    expect(find.text('ننتظر رد أزياء ليان'), findsOneWidget);
    expect(find.text('مروة كريم'), findsOneWidget);
  });

  testWidgets('سعر آخر بلوحة الأرقام: أول رقم يبدأ مبلغاً جديداً، ولا يُرسل ما ليس أقل', (
    tester,
  ) async {
    final phone = await openDay(
      tester,
      day(two),
      answers: {'POST /shipments/DX-1/amounts': (_) => <String, Object?>{}},
    );
    await press(tester, 'لم تُسلَّم');
    await press(tester, 'السعر مختلف');
    await press(tester, 'رفض الأجرة');
    expect(find.text('45,000'), findsOneWidget);
    await press(tester, '6');
    await press(tester, '0');
    await press(tester, '000');
    expect(find.text('اكتب أقل من 50,000'), findsOneWidget);
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    expect(phone.countTo('POST /shipments/DX-1/amounts'), 0);
    await tester.tap(find.bySemanticsLabel('امسح رقماً'));
    await tester.pumpAndSettle();
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    expect(phone.lastTo('POST /shipments/DX-1/amounts'), containsPair('amount', 6000));
  });

  testWidgets('العنوان: يختار ما فيه، والضغطة الأولى لا تسجل', (tester) async {
    final phone = await openDay(tester, day(two));
    await press(tester, 'لم تُسلَّم');
    await press(tester, 'العنوان خطأ');
    await passUndoTime(tester);
    expect(phone.results, isEmpty);
    await press(tester, 'العنوان ناقص');
    await press(tester, 'سجّلها، والتالي');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('reason', 'address_problem'));
    expect(phone.results.single, containsPair('note', 'العنوان ناقص'));
  });

  testWidgets('بلا إنترنت: يأخذ رمز الموافقة من الفرع، فيقبض المبلغ الجديد ويرسل الرمز معه', (
    tester,
  ) async {
    final phone = await openDay(tester, day(two));
    phone.isOffline = true;
    await press(tester, 'شيء مختلف');
    await press(tester, 'يريد سعراً آخر');
    await press(tester, 'لا يملك المبلغ');
    expect(find.text('رمز الموافقة من الفرع'), findsNothing);
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    // ما يُقرأ للفرع لا يتغير تحت إصبعه
    expect(find.bySemanticsLabel('امسح رقماً'), findsNothing);
    await press(tester, 'غيّر المبلغ');
    expect(find.bySemanticsLabel('امسح رقماً'), findsOneWidget);
    await press(tester, 'أرسل للتاجر وأكمل غيرها');
    final code = find.byType(TextField).first;
    await tester.ensureVisible(code);
    await tester.enterText(code, '000000');
    await tester.pumpAndSettle();
    expect(find.text('ليس لهذا الطلب. تأكد معهم من الرمز والمبلغ'), findsOneWidget);
    await tester.enterText(code, '791903');
    await tester.pumpAndSettle();
    expect(find.text('وافق التاجر على 45,000'), findsOneWidget);
    await slide(tester, 'استلمت 45,000');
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

    expect(find.text('قطعتان: قميص وحذاء'), findsOneWidget);
    expect(find.text('اسحب: استلمت 30,000'), findsOneWidget);
    await press(tester, 'أخذها كلها');
    expect(find.text('قطعتان: قميص وحذاء'), findsNothing);
    expect(find.text('اسحب: استلمت 50,000'), findsOneWidget);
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
    await slide(tester, 'استلمت 50,000');
    await slide(tester, 'استلمت 25,000');
    await passUndoTime(tester);
    expect(find.text('نتيجة زهراء محمد عند المشرف'), findsOneWidget);
    expect(find.text('سجّل مروة كريم من جديد'), findsOneWidget);
    expect(find.text('مروة كريم'), findsOneWidget);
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
    phone.isOffline = true;
    await slide(tester, 'استلمت 50,000');
    await slide(tester, 'استلمت 25,000');
    phone.day = day([two.first]);
    phone.isOffline = false;
    await passUndoTime(tester);
    expect(find.text('سجّل زهراء محمد من جديد'), findsOneWidget);
    expect(find.text('زهراء محمد'), findsOneWidget);
  });
}
