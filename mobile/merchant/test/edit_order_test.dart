import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';
import 'writing.dart';

void main() {
  setUp(startEmptyPhone);

  const question = 'تترك ما عدّلته؟';

  Future<FakeServer> edit(WidgetTester tester) async {
    tester.view
      ..physicalSize = const Size(400, 2400)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /shipments/260000001': (_) => shipmentFile(over: {'mayEdit': true}),
      'PUT /shipments/260000001': (_) => shipmentFile(),
    });
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await press(tester, 'الطلبات');
    await press(tester, 'مريم حسن');
    await press(tester, 'عدّل الطلب');
    return server;
  }

  Future<void> back(WidgetTester tester) async {
    await tester.tap(find.byTooltip('رجوع').last);
    await tester.pumpAndSettle();
  }

  for (final (by, leave) in [
    ('زر الشاشة', back),
    (
      'زر الهاتف',
      (WidgetTester tester) async {
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
      },
    ),
  ]) {
    testWidgets('يترك تعديلاً لم يحفظه بـ$by: يُسأل، ويبقى ما كتبه حتى يختار تركه', (tester) async {
      final server = await edit(tester);
      await writeIn(tester, 'اسم الزبون', 'نور كاظم');
      await leave(tester);
      expect(find.text(question), findsOneWidget);
      await press(tester, 'أكمل التعديل');
      expect(writtenIn(tester, 'اسم الزبون'), 'نور كاظم');
      await leave(tester);
      await press(tester, 'اتركه بلا حفظ');
      expect(find.text('تعديل الطلب'), findsNothing);
      expect(find.text('طلب رقم 260000001'), findsOneWidget);
      expect(server.allTo('PUT /shipments/260000001'), isEmpty);
    });
  }

  testWidgets('لم يغيّر شيئاً، أو أرجعه كما كان، أو حفظ: لا يُسأل', (tester) async {
    await edit(tester);
    await back(tester);
    expect(find.text(question), findsNothing);
    await press(tester, 'عدّل الطلب');
    final name = writtenIn(tester, 'اسم الزبون');
    await writeIn(tester, 'اسم الزبون', 'نور كاظم');
    await writeIn(tester, 'اسم الزبون', name);
    await back(tester);
    expect(find.text('تعديل الطلب'), findsNothing);
    await press(tester, 'عدّل الطلب');
    await writeIn(tester, 'اسم الزبون', 'نور كاظم');
    await press(tester, 'احفظ التعديل');
    expect(find.text(question), findsNothing);
    expect(find.text('تعديل الطلب'), findsNothing);
  });

  testWidgets('ما يتغير بالضغط لا بالكتابة يُحسب تعديلاً', (tester) async {
    await edit(tester);
    await press(tester, 'الزبون دفع لي مسبقاً');
    await back(tester);
    expect(find.text(question), findsOneWidget);
  });
}
