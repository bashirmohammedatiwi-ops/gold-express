/// ما يثبت التسليم عند الباب: صورة أو رمز، وما يفعله إذا لم يصل الرمز
library;

import 'package:courier/store/phone_store.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

Json _needs(String need, {String? code, int amount = 1200000}) => stop(
  'DX-1',
  'مصطفى عادل',
  amount: amount,
  over: {
    'proof': {'need': need, 'code': code},
  },
);

const _code = 'POST /courier-app/stops/DX-1/code';

void main() {
  Future<Phone> atDoor(
    WidgetTester tester,
    Json one, {
    Map<String, Answer> answers = const {},
  }) async {
    final phone = await openDay(
      tester,
      day([one]),
      answers: {
        _code: (body) => {'tail': '67'},
        '$_code/help': (_) => {'ok': true},
        '$_code/check': (body) => body['code'] == '1234'
            ? {'need': 'code', 'code': 'customer'}
            : const Refusal(422, 'invalid', 'راجع ما كتبته', {'code': 'الرمز غير صحيح'}),
        ...answers,
      },
    );
    return phone;
  }

  Future<void> passUndoTime(WidgetTester tester) async {
    await tester.pump(undoTime + const Duration(seconds: 1));
    await tester.pumpAndSettle();
  }

  Future<void> type(WidgetTester tester, String code) async {
    await tester.enterText(find.byType(TextField), code);
    await tester.pumpAndSettle();
  }

  int photosSent(Phone phone) =>
      phone.received.where((one) => one.$1.startsWith('PUT /courier-app/photos/')).length;
  bool isLocked(WidgetTester tester, String label) {
    final slide = tester.widget<SlideToConfirm>(find.byType(SlideToConfirm));
    expect(slide.label, label);
    return slide.onConfirmed == null;
  }

  testWidgets('بلا نقد: الصورة أولاً، وتصل بعد نتيجتها', (tester) async {
    final phone = await atDoor(tester, _needs('code_or_photo', amount: 0));
    expect(find.text('سلّمتها، بلا نقد'), findsNothing);
    await press(tester, 'صوّر التسليم أولاً');
    expect(find.bySemanticsLabel('صورة التسليم'), findsWidgets);
    await slide(tester, 'سلّمتها، بلا نقد');
    expect(phone.results, isEmpty);
    expect(photosSent(phone), 0);
    await passUndoTime(tester);
    final [id as String] = phone.results.single['photos'] as List;
    expect(phone.lastTo('PUT /courier-app/photos/$id')['number'], 'DX-1');
    expect(await phone.store.photoToSend(courierId), null);
  });

  testWidgets('الصورة التي التقطها أمام عينه في كل هاتف، لا تحت الأزرار', (tester) async {
    await tester.runAsync(loadFonts);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    for (final height in const [640.0, 740.0, 800.0]) {
      tester.view.physicalSize = Size(360, height);
      await atDoor(tester, _needs('code_or_photo', amount: 0));
      await press(tester, 'صوّر التسليم أولاً');
      final photo = tester.getRect(find.bySemanticsLabel('صورة التسليم').first);
      final slide = tester.getRect(find.byType(SlideToConfirm));
      expect(photo.bottom, lessThanOrEqualTo(slide.top), reason: '$height');
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('صورة لم تُرفع لا تعيد نتيجتها، وتُعاد وحدها في الدورة القادمة', (tester) async {
    final phone = await atDoor(tester, _needs('code_or_photo', amount: 0));
    phone.photoAnswer = const Refusal(500, 'internal', 'تعطل السيرفر');
    await press(tester, 'صوّر التسليم أولاً');
    await slide(tester, 'سلّمتها، بلا نقد');
    await passUndoTime(tester);
    expect(photosSent(phone), 1);
    phone.photoAnswer = null;
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(photosSent(phone), 2);
    expect(phone.results, hasLength(1));
    expect(await phone.store.photoToSend(courierId), null);
  });

  testWidgets('تراجع عن التسليم: تذهب صورته معه', (tester) async {
    final phone = await atDoor(tester, _needs('code_or_photo', amount: 0));
    await press(tester, 'صوّر التسليم أولاً');
    await slide(tester, 'سلّمتها، بلا نقد');
    await tester.tap(find.text('تراجع'));
    await tester.pumpAndSettle();
    expect(find.text('صوّر التسليم أولاً'), findsOneWidget);
    await passUndoTime(tester);
    expect(phone.results, isEmpty);
    expect(await phone.store.select(phone.store.photos).get(), isEmpty);
  });

  testWidgets('غالية: لا تُسلَّم قبل الرمز، والخطأ يُكتب تحته', (tester) async {
    final phone = await atDoor(tester, _needs('code'));
    expect(find.text('قيمتها عالية، فلا تُسلَّم بلا رمز الزبون'), findsOneWidget);
    expect(find.byType(SlideToConfirm), findsNothing);
    await press(tester, 'أرسل الرمز إلى هاتفه');
    expect(isLocked(tester, 'استلمت 1,200,000'), true);
    expect(find.text('اكتب الرمز الذي وصل هاتفه المنتهي بـ67'), findsOneWidget);
    // ينزلق الحقل إلى الظهور وحده، فوق أزرار الأسفل
    final field = tester.getRect(find.byType(EditableText));
    expect(field.bottom, lessThan(tester.getRect(find.byType(SlideToConfirm)).top));
    await type(tester, '9999');
    expect(find.text('الرمز غير صحيح'), findsOneWidget);
    await type(tester, '1234');
    expect(find.text('قيمتها عالية، فلا تُسلَّم بلا رمز الزبون'), findsNothing);
    expect(find.text('الرمز صحيح'), findsOneWidget);
    expect(tester.state<ScrollableState>(find.byType(Scrollable).first).position.pixels, 0);
    await slide(tester, 'استلمت 1,200,000');
    await passUndoTime(tester);
    expect(phone.results.single['collected'], 1200000);
    expect(phone.results.single.containsKey('photos'), false);
  });

  testWidgets('هاتف قصير ولوحة الأرقام مفتوحة: المبلغ والحقل وزر المساعدة ظاهرة معاً', (
    tester,
  ) async {
    await tester.runAsync(loadFonts);
    tester.view
      ..physicalSize = const Size(360, 640)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await atDoor(tester, _needs('code'));
    await press(tester, 'أرسل الرمز إلى هاتفه');
    const keyboard = 260.0;
    tester.view.viewInsets = const FakeViewPadding(bottom: keyboard);
    await tester.pumpAndSettle();
    final help = tester.getRect(find.text('لم يصل الرمز'));
    final field = tester.getRect(find.byType(EditableText));
    final amount = tester.getRect(find.text('1,200,000'));
    expect(help.bottom, lessThan(640 - keyboard));
    expect(field.bottom, lessThan(help.top));
    expect(amount.top, greaterThan(0));
    expect(find.byType(SlideToConfirm), findsNothing);
  });

  testWidgets('لم يصل الرمز: مرة ثانية، ثم المتابعة، ثم صاحب المتجر، ثم تعود معه', (tester) async {
    final phone = await atDoor(tester, _needs('code'));
    await press(tester, 'أرسل الرمز إلى هاتفه');
    await press(tester, 'لم يصل الرمز');
    expect(phone.countTo(_code), 2);
    await press(tester, 'أخبر المتابعة');
    expect(phone.countTo('$_code/help'), 1);
    await press(tester, 'هاتفه مغلق');
    expect(phone.lastTo(_code), {'to': 'owner'});
    await press(tester, 'أعيدها');
    await passUndoTime(tester);
    expect(phone.results.single, containsPair('reason', 'no_code'));
    expect(phone.results.single, containsPair('result', 'fail_attempt'));
  });

  for (final why in ['messages_off', 'message_not_sent']) {
    testWidgets('لا رسالة تصله ($why): المتابعة تعرف بضغطة واحدة، ورمزها يُكتب هنا', (
      tester,
    ) async {
      final phone = await atDoor(
        tester,
        _needs('code'),
        answers: {_code: (_) => Refusal(503, why, 'لم تُرسل')},
      );
      await press(tester, 'أرسل الرمز إلى هاتفه');
      expect(phone.countTo('$_code/help'), 1);
      expect(find.text('المتابعة تتصل به وتقرأ له رمزاً'), findsOneWidget);
      expect(find.text('هاتفه مغلق'), findsNothing);
      expect(find.text('أعيدها'), findsOneWidget);
      await type(tester, '1234');
      expect(find.text('الرمز صحيح'), findsOneWidget);
    });
  }

  testWidgets('صورة لم يقبلها السيرفر: يعرف المندوب، ولا تُرسل مرة أخرى', (tester) async {
    final phone = await atDoor(tester, _needs('code_or_photo', amount: 0));
    phone.photoAnswer = const Refusal(422, 'invalid', 'الملف ليس صورة');
    await press(tester, 'صوّر التسليم أولاً');
    await slide(tester, 'سلّمتها، بلا نقد');
    await passUndoTime(tester);
    await tester.pumpAndSettle();
    expect(find.text('صورة DX-1 لم تُقبل'), findsOneWidget);
    expect(find.text('الملف ليس صورة'), findsOneWidget);
    await press(tester, 'عرفت');
    expect(find.text('صورة DX-1 لم تُقبل'), findsNothing);
    expect(photosSent(phone), 1);
  });

  testWidgets('الرمز البديل وحده لا يكفي، فمعه صورة', (tester) async {
    await atDoor(
      tester,
      _needs('code'),
      answers: {
        '$_code/check': (_) => {'need': 'code', 'code': 'substitute'},
      },
    );
    await press(tester, 'أرسل الرمز إلى هاتفه');
    await type(tester, '5678');
    expect(find.text('الرمز البديل صحيح. صوّر التسليم معه.'), findsOneWidget);
    await press(tester, 'صوّر التسليم أولاً');
    expect(isLocked(tester, 'استلمت 1,200,000'), false);
  });

  testWidgets('بلا إنترنت: تتحقق المتابعة من الرمز بالهاتف، ويحكم السيرفر عند رجوعه', (
    tester,
  ) async {
    final phone = await atDoor(tester, _needs('code'));
    phone.isOffline = true;
    await press(tester, 'أرسل الرمز إلى هاتفه');
    expect(find.text('اتصل بالفرع'), findsOneWidget);
    await press(tester, 'قالت المتابعة: الرمز صحيح');
    await slide(tester, 'استلمت 1,200,000');
    phone
      ..isOffline = false
      ..answers['POST /courier-app/results'] = (body) => [
        for (final one in (body['results'] as List).cast<Json>())
          {
            ...{'requestId': one['requestId'], 'outcome': 'again'},
            'message': 'لا تُسلَّم بلا رمز الزبون',
          },
      ];
    await passUndoTime(tester);
    expect(find.text('سجّل مصطفى عادل من جديد'), findsOneWidget);
  });
}
