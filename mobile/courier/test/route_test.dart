/// الشاشة الأولى الجديدة: السحب، والزبون الذي أمامه، والمسح من أي مكان، وكل قياس هاتف
library;

import 'package:courier/scan/scan_any_screen.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter/semantics.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  final two = [stop('DX-1', 'زهراء محمد'), stop('DX-2', 'مروة كريم', amount: 25000)];

  Future<int> recorded(Phone phone) async =>
      (await phone.store.select(phone.store.results).get()).length;

  testWidgets('سحبة ناقصة ترجع ولا تسجل، والكاملة تسجل مرة واحدة', (tester) async {
    final phone = await openDay(tester, day(two));
    await slide(tester, 'استلمت 50,000', part: 0.7);
    expect(await recorded(phone), 0);
    expect(find.text('اسحب: استلمت 50,000'), findsOneWidget);
    await slide(tester, 'استلمت 50,000', settles: false);
    // الإصبع ما زال يسحب مكانها
    await tester.dragFrom(
      tester.getCenter(find.byType(SlideToConfirm)) + const Offset(200, 0),
      const Offset(-700, 0),
    );
    await tester.pumpAndSettle();
    expect(await recorded(phone), 1);
  });

  testWidgets('لمسة على السحب لا تسجل، وزر قارئ الشاشة يسجل', (tester) async {
    final handle = tester.ensureSemantics();
    final phone = await openDay(tester, day(two));
    await tester.pump(const Duration(seconds: 1));
    await tester.tap(find.text('اسحب: استلمت 50,000'));
    await tester.pumpAndSettle();
    expect(await recorded(phone), 0);
    final button = tester.getSemantics(find.bySemanticsLabel('استلمت 50,000'));
    expect(button, isSemantics(isButton: true, hasTapAction: true));
    tester.binding.performSemanticsAction(
      SemanticsActionEvent(
        type: SemanticsAction.tap,
        viewId: tester.view.viewId,
        nodeId: button.id,
      ),
    );
    await tester.pumpAndSettle();
    expect(await recorded(phone), 1);
    handle.dispose();
  });

  testWidgets('تجددت القائمة وهو عند الباب: يبقى زبونه أمامه', (tester) async {
    final phone = await openDay(tester, day(two));
    phone.day = day([stop('DX-0', 'سجى عادل'), ...two.reversed]);
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(find.text('بقي 3 من 3'), findsOneWidget);
    expect(find.text('زهراء محمد'), findsOneWidget);
    phone.day = day([stop('DX-0', 'سجى عادل'), two.last]);
    await tester.pump(const Duration(minutes: 1));
    await tester.pumpAndSettle();
    expect(find.text('زهراء محمد'), findsNothing);
    expect(find.text('سجى عادل'), findsOneWidget);
  });

  testWidgets('اختفى شريط التراجع تحت إصبعه: ضغطته لا تقع على مربع آخر', (tester) async {
    final phone = await openDay(tester, day(two));
    await slide(tester, 'استلمت 50,000');
    await tester.tap(find.text('لم تُسلَّم'));
    await tester.pumpAndSettle();
    final before = tester.getCenter(find.text('العنوان خطأ')).dy;
    await tester.pump(const Duration(seconds: 10));
    await tester.pump();
    expect(find.text('تراجع'), findsNothing);
    expect(tester.getCenter(find.text('العنوان خطأ')).dy, isNot(before));
    await tester.tap(find.text('العنوان خطأ'), warnIfMissed: false);
    await tester.pump(const Duration(milliseconds: 600));
    expect(find.text('لماذا لم تُسلَّم؟'), findsOneWidget);
    expect(phone.results, hasLength(1));
    await tester.tap(find.text('العنوان خطأ'));
    await tester.pumpAndSettle();
    expect(find.text('ما مشكلة العنوان؟'), findsOneWidget);
    expect(await recorded(phone), 0);
  });

  testWidgets('أكثر من بطاقتين فوق الزبون: الأولى، والباقي في الدرب', (tester) async {
    Json asked(int id) => stop(
      'DX-1$id',
      'زبون $id',
      over: {
        'askedAmount': {'kind': 'amount', 'amount': 45000, 'status': 'waiting', 'dueAt': null},
      },
    );
    await openDay(tester, day([...two, asked(1), asked(2), asked(3)]));
    expect(find.text('ننتظر رد أزياء ليان'), findsOneWidget);
    await tester.tap(find.text('و2 غيرها تنتظرك'));
    await tester.pumpAndSettle();
    expect(find.text('ننتظر رد أزياء ليان'), findsNWidgets(3));
  });

  Future<void> scan(WidgetTester tester, Phone phone, String label) async {
    await tester.tap(find.bySemanticsLabel('امسح أي ملصق'));
    await tester.pumpAndSettle();
    phone.label = label;
    await tester.tap(find.text('الكاميرا'));
    await tester.pumpAndSettle();
  }

  testWidgets('مسح ملصق في قائمته يفتح زبونه ولو بلا إنترنت', (tester) async {
    final phone = await openDay(tester, day(two));
    phone.isOffline = true;
    await scan(tester, phone, 'dx-2');
    expect(find.text('مروة كريم'), findsOneWidget);
    expect(find.text('اسحب: استلمت 25,000'), findsOneWidget);
  });

  testWidgets('ملصق غريب: لا يبدأ كشف قبل أن يوافق، ورفض السيرفر كما هو', (tester) async {
    const start = 'POST /handovers/by-label';
    final phone = await openDay(
      tester,
      day(two),
      answers: {start: (_) => const Refusal(409, 'in_stock', 'هذه في مخزن الفرع')},
    );
    await scan(tester, phone, '777');
    expect(find.text('تستلمها من تاجر؟'), findsOneWidget);
    expect(phone.countTo(start), 0);
    await press(tester, 'نعم، ابدأ العدّ');
    expect(phone.lastTo(start), {'code': '777'});
    expect(find.text('هذه في مخزن الفرع'), findsOneWidget);
  });

  testWidgets('رقم قديم على شحنتين معه: يختار، ثم تُفتح شاشة التي في يده', (tester) async {
    Json old(String number, String name) => stop(
      number,
      name,
      over: {
        'otherNumbers': ['8842'],
      },
    );
    final phone = await openDay(
      tester,
      day([...two, old('DX-7', 'هدى سالم'), old('DX-8', 'علي حسن')]),
    );
    await scan(tester, phone, '8842');
    expect(find.text('أيها أمامك؟'), findsOneWidget);
    await press(tester, 'علي حسن');
    expect(find.text('علي حسن'), findsOneWidget);
    expect(find.text('أيها أمامك؟'), findsNothing);
  });

  testWidgets('وصل قد يكون لملصق قديم: يُسأل عن الاسم ثم يبدأ الكشف', (tester) async {
    const start = 'POST /handovers/by-label';
    final phone = await openDay(
      tester,
      day(two),
      answers: {
        start: (body) => body['code'] == '=DX-9'
            ? {'id': 9}
            : const Refusal(409, 'is_it_this', 'هل هذه هي؟', {}, [
                {
                  ...{'code': '=DX-9', 'number': 'DX-9', 'recipientName': 'أم حسين'},
                  ...{'merchantName': 'أزياء ليان', 'branchName': null},
                },
              ]),
        'GET /handovers/9': (_) => const Refusal(404, 'not_found', 'لا كشف'),
      },
    );
    await scan(tester, phone, '777');
    await press(tester, 'نعم، ابدأ العدّ');
    await press(tester, 'أم حسين');
    expect(phone.lastTo(start), {'code': '=DX-9'});
  });

  testWidgets('كل قياس هاتف وخط، نهاراً وليلاً: لا شيء يُقص، وزر المال ظاهر', (tester) async {
    await tester.runAsync(loadFonts);
    addTearDown(tester.view.reset);
    addTearDown(tester.platformDispatcher.clearAllTestValues);
    final hard = stop(
      'DX-1',
      'زهراء محمد عبد الرضا',
      amount: 1250000,
      over: {
        ...{'notes': 'اتصل قبل أن تصل بربع ساعة', 'allowOpen': false, 'visit': 3},
        ...{'isFromBefore': true, 'dayNumber': 2, 'phone2': '07705550122'},
      },
    );
    await openDay(tester, day([hard, two.last]));
    Future<void> tapping(Finder what) async {
      await tester.ensureVisible(what);
      await tester.pumpAndSettle();
      await tester.tap(what);
      await tester.pumpAndSettle();
    }

    tester.view.devicePixelRatio = 1;
    for (final size in const [Size(360, 640), Size(390, 800)]) {
      for (final scale in const [1.0, 1.3, 2.0]) {
        for (final light in Brightness.values) {
          tester.view.physicalSize = size;
          tester.platformDispatcher
            ..textScaleFactorTestValue = scale
            ..platformBrightnessTestValue = light;
          await tester.pumpAndSettle();
          if (scale == 1) {
            final money = tester.getRect(find.byType(SlideToConfirm));
            expect(money.bottom, lessThan(size.height));
          }
          await tapping(find.byTooltip('درب اليوم'));
          await tapping(find.byTooltip('رجوع'));
          await tapping(find.text('لم تُسلَّم'));
          await tapping(find.text('لا يرد أو غير موجود'));
          await tapping(find.byTooltip('رجوع'));
          await tapping(find.byTooltip('رجوع'));
          await tapping(find.text('شيء مختلف'));
          for (final tile in const [
            'أخذ قسماً منها',
            'يريد سعراً آخر',
            'تبديل',
            'تالفة أو ناقصة',
          ]) {
            await tapping(find.text(tile));
            await tapping(find.byTooltip('رجوع'));
            // السعر والتالفة يعودان إلى الشحنة، فتُفتح المربعات من جديد
            if (find.text(tile).evaluate().isEmpty) await tapping(find.text('شيء مختلف'));
          }
          await tapping(find.byTooltip('رجوع'));
        }
      }
    }
  });

  testWidgets('زر الرجوع في الهاتف: إلى الدرب من المسح وإنهاء اليوم وأي قسم، ومن الدرب يخرج', (
    tester,
  ) async {
    await openDay(tester, day(two));
    Future<bool> back() async {
      final isOurs = await tester.binding.handlePopRoute();
      await tester.pumpAndSettle();
      return isOurs;
    }

    await tester.tap(find.bySemanticsLabel('امسح أي ملصق'));
    await tester.pumpAndSettle();
    expect(find.byType(ScanAnyScreen), findsOneWidget);
    expect(await back(), isTrue);
    expect(find.text('بقي 2 من 2'), findsOneWidget);

    await openClosingScreen(tester);
    expect(await back(), isTrue);
    expect(find.text('بقي 2 من 2'), findsOneWidget);

    await tester.tap(find.text('المساعدة'));
    await tester.pumpAndSettle();
    expect(await back(), isTrue);
    expect(find.text('بقي 2 من 2'), findsOneWidget);
    expect(await back(), isFalse);
  });
}
