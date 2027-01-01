import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

/// ما يقرأه التاجر بنظرة: أين الطلب، وما خطوته، وكيف جاء مبلغه
void main() {
  Future<void> show(WidgetTester tester, Widget child, {double text = 1, bool isDark = false}) =>
      tester.pumpWidget(
        MaterialApp(
          theme: themeOf(isDark ? Brightness.dark : Brightness.light),
          builder: (context, screen) => MediaQuery(
            data: MediaQuery.of(context).copyWith(textScaler: TextScaler.linear(text)),
            child: Directionality(textDirection: TextDirection.rtl, child: screen!),
          ),
          home: Scaffold(
            body: SingleChildScrollView(child: SizedBox(width: 328, child: child)),
          ),
        ),
      );

  List<RoadStop> stops({void Function(int)? open, int? count}) => [
    for (final (index, name) in ['عندك', 'عند الشركة', 'مع المندوب', 'وصل'].indexed)
      RoadStop(
        LucideIcons.package,
        name,
        count: count,
        onTap: open == null ? null : () => open(index),
      ),
  ];

  testWidgets('الطريق يقول لقارئ الشاشة أين الطلب، وما مضى بعلامة صح', (tester) async {
    await show(tester, Road(stops(), at: 2));
    expect(find.bySemanticsLabel('مع المندوب، 3 من 4'), findsOneWidget);
    expect(find.byIcon(LucideIcons.check), findsNWidgets(2));
    await show(tester, Road(stops(), at: 3));
    expect(find.byIcon(LucideIcons.check), findsNWidgets(4));
  });

  testWidgets('كل عدد في الطريق يفتح ما يعدّه، بخط كبير أيضاً', (tester) async {
    for (final text in [1.0, 2.0]) {
      final opened = <int>[];
      await show(tester, Road(stops(open: opened.add, count: 12500), calls: true), text: text);
      for (final name in ['عندك', 'عند الشركة', 'مع المندوب', 'وصل']) {
        await tester.tap(find.text(name));
      }
      expect(opened, [0, 1, 2, 3]);
      expect(tester.takeException(), isNull);
    }
  });

  testWidgets('الخطوات بأرقامها، وما انتهى منها «تم»', (tester) async {
    await show(
      tester,
      const NumberedSteps([
        NumberedStep('اطبع الملصقات', state: StepMark.done),
        NumberedStep('اطلب المندوب', state: StepMark.now, children: [Text('اختر الموعد')]),
        NumberedStep('عدّ وسلّم', state: StepMark.later, note: 'حين يصل'),
      ]),
    );
    expect(find.bySemanticsLabel('تم'), findsOneWidget);
    expect(find.text('1'), findsNothing);
    expect(find.text('2'), findsOneWidget);
    expect(find.text('3'), findsOneWidget);
    expect(find.text('اختر الموعد'), findsOneWidget);
    expect(find.text('حين يصل'), findsOneWidget);
  });

  testWidgets('الحساب يقرأ كل اسم مع مبلغه، وما يُطرح بإشارته، ليلاً وبخط كبير', (tester) async {
    for (final (text, isDark) in [(1.0, false), (2.0, true)]) {
      await show(
        tester,
        const Equation(
          [('يدفع الزبون', 45000), ('أجرة التوصيل', -5000)],
          result: ('الصافي لك', 40000),
        ),
        text: text,
        isDark: isDark,
      );
      expect(find.bySemanticsLabel(RegExp('^يدفع الزبون[^]*45,000')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('^أجرة التوصيل[^]*− 5,000')), findsOneWidget);
      expect(find.bySemanticsLabel(RegExp('^الصافي لك[^]*40,000')), findsOneWidget);
      await expectLater(tester, meetsGuideline(textContrastGuideline));
      expect(tester.takeException(), isNull);
    }
  });
}
