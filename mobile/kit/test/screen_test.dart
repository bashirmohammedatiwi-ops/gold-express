import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

void main() {
  const keyboard = 260.0;

  Future<void> show(WidgetTester tester, {List<Widget>? whileTyping}) async {
    tester.view
      ..physicalSize = const Size(360, 640)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final note = TextEditingController();
    addTearDown(note.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: themeOf(Brightness.light),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: AppScreen(
            title: 'اعتراض',
            footer: [
              AppButton('أرسل', onPressed: () {}),
              AppButton('ليس الآن', onPressed: () {}),
            ],
            footerWhileTyping: whileTyping,
            children: [
              const SizedBox(height: 300),
              AppField('ماذا حدث؟', controller: note),
            ],
          ),
        ),
      ),
    );
    await tester.ensureVisible(find.byType(TextField));
    await tester.tap(find.byType(TextField));
    tester.view.viewInsets = const FakeViewPadding(bottom: keyboard);
    await tester.pumpAndSettle();
  }

  testWidgets('هاتف قصير ولوحة المفاتيح مفتوحة: الحقل وأزرار الأسفل فوقها', (tester) async {
    await show(tester);
    final last = tester.getRect(find.widgetWithText(AppButton, 'ليس الآن'));
    expect(last.bottom, lessThanOrEqualTo(640 - keyboard));
    final first = tester.getRect(find.widgetWithText(AppButton, 'أرسل'));
    expect(tester.getRect(find.byType(TextField)).bottom, lessThanOrEqualTo(first.top));
  });

  testWidgets('شاشة تبقي زراً واحداً ما دام يكتب، والباقي يعود بعدها', (tester) async {
    await show(tester, whileTyping: [AppButton('لم يصل الرمز', onPressed: () {})]);
    expect(find.text('لم يصل الرمز'), findsOneWidget);
    expect(find.text('أرسل'), findsNothing);
    tester.view.resetViewInsets();
    await tester.pumpAndSettle();
    expect(find.text('أرسل'), findsOneWidget);
  });

  testWidgets('أول شاشة ولوحة المفاتيح مفتوحة: كلمة السر وزر الدخول فوقها معاً', (tester) async {
    tester.view
      ..physicalSize = const Size(360, 640)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final password = TextEditingController();
    addTearDown(password.dispose);
    await tester.pumpWidget(
      MaterialApp(
        theme: themeOf(Brightness.light),
        home: Welcome(
          text: 'قائمة يومك',
          footer: [
            AppButton('دخول', onPressed: () {}),
            AppButton('أول مرة', onPressed: () {}),
          ],
          children: [
            const SizedBox(height: 200),
            AppField('كلمة السر', controller: password, kind: FieldKind.password),
          ],
        ),
      ),
    );
    await tester.tap(find.byType(TextField));
    tester.view.viewInsets = const FakeViewPadding(bottom: keyboard);
    await tester.pumpAndSettle();
    final enter = tester.getRect(find.widgetWithText(AppButton, 'دخول'));
    expect(enter.bottom, lessThanOrEqualTo(640 - keyboard));
    expect(tester.getRect(find.byType(TextField)).bottom, lessThanOrEqualTo(enter.top));
    expect(find.text('أول مرة'), findsNothing);
  });

  testWidgets('أكبر خط على هاتف ضيق: الهاتف والمبلغ يُقرآن كاملين في خانتيهما', (tester) async {
    tester.view
      ..physicalSize = const Size(360, 900)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.runAsync(loadFonts);
    final main = {FieldKind.phone: '07705550308', FieldKind.amount: '1,250,000'};
    await tester.pumpWidget(
      MaterialApp(
        theme: themeOf(Brightness.light),
        builder: (context, child) => MediaQuery(
          data: MediaQuery.of(context).copyWith(textScaler: const TextScaler.linear(2)),
          child: child!,
        ),
        home: AppScreen(
          title: 'طلب جديد',
          children: [
            AppCard(
              children: [
                for (final MapEntry(key: kind, value: text) in main.entries)
                  for (final isMain in [false, true])
                    AppField(
                      '$kind $isMain',
                      controller: TextEditingController(text: text),
                      kind: kind,
                      isMain: isMain,
                      action: isMain
                          ? null
                          : HeaderAction(LucideIcons.clipboardPaste, 'الصق', () {}),
                    ),
              ],
            ),
          ],
        ),
      ),
    );
    for (final text in tester.stateList<EditableTextState>(find.byType(EditableText))) {
      final field = text.renderEditable;
      expect(field.getMaxIntrinsicWidth(double.infinity), lessThanOrEqualTo(field.size.width));
    }
  });

  testWidgets('تاريخ قديم طويل بجانب السطر ينزل إلى سطرين ولا يخرج من هاتف ضيق', (tester) async {
    tester.view
      ..physicalSize = const Size(320, 640)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    const old = '28 كانون الأول 2025 10:30 ص';
    await tester.pumpWidget(
      MaterialApp(
        theme: themeOf(Brightness.light),
        home: const Directionality(
          textDirection: TextDirection.rtl,
          child: Material(
            child: LineRow(
              title: 'وصلت مخزن الفرع',
              aside: Text(old, style: Texts.small),
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(tester.getRect(find.text(old)).left, greaterThanOrEqualTo(0));
    expect(tester.getSize(find.text(old)).width, lessThan(160));
  });
}
