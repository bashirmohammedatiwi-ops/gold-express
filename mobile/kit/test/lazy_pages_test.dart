import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

class _Paging extends PagedNotifier<int> {
  final pending = Completer<Paged<int>>();
  int generation = 0;

  @override
  Future<Paged<int>> read(int? cursor) async {
    if (cursor == null) return Paged([++generation], 1);
    return pending.future;
  }
}

void main() {
  test('رد الصفحة القديمة لا يُلحق شحنات بالقائمة بعد تحديثها', () async {
    final provider = AsyncNotifierProvider<_Paging, Paged<int>>(_Paging.new);
    final container = ProviderContainer();
    addTearDown(container.dispose);
    await container.read(provider.future);
    final notifier = container.read(provider.notifier);
    final next = notifier.more();
    await Future<void>.delayed(Duration.zero);
    await container.refresh(provider.future);
    notifier.pending.complete(const Paged([77], null));
    await next;
    expect(container.read(provider).requireValue.items, [2]);
    expect(container.read(provider).requireValue.nextCursor, 1);
  });

  testWidgets('قائمة من خمسة آلاف صف تبني ما يحيط بالجزء الظاهر فقط', (tester) async {
    tester.view
      ..physicalSize = const Size(360, 800)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final built = <int>{};
    final data = Paged(List.generate(5000, (i) => i), null);
    await tester.pumpWidget(
      MaterialApp(
        theme: themeOf(Brightness.light),
        home: Directionality(
          textDirection: TextDirection.rtl,
          child: AppScreen(
            title: 'شحناتي',
            sliver: PagedRows<int>(
              AsyncData(data),
              isSliver: true,
              isApart: true,
              emptyText: 'لا توجد شحنات',
              onRetry: () {},
              onMore: () async {},
              row: (i) {
                built.add(i);
                return SizedBox(height: 96, child: Text('شحنة $i'));
              },
            ),
            children: const [Text('تصفية')],
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(built, contains(0));
    expect(built.length, lessThan(20));
    final first = built.length;
    await tester.drag(find.byType(CustomScrollView), const Offset(0, -550));
    await tester.pumpAndSettle();
    expect(built.length, greaterThan(first));
    expect(built.length, lessThan(40));
    expect(find.text('شحنة 0'), findsNothing);
  });
}
