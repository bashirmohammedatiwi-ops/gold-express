import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const interval = Duration(seconds: 20);

  testWidgets('العودة السريعة تبقي الموعد الأصلي ولا تضاعف المؤقت', (tester) async {
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    final container = ProviderContainer();
    var reads = 0;
    final source = Provider<int>((ref) {
      ref.refreshWhileShown(every: interval);
      return ++reads;
    });
    try {
      final first = container.listen(source, (_, _) {});
      await tester.pump(const Duration(seconds: 8));
      first.close();
      await tester.pump(const Duration(seconds: 7));
      container.listen(source, (_, _) {});
      await tester.pump(const Duration(seconds: 4));
      expect(reads, 1);
      await tester.pump(const Duration(seconds: 1));
      expect(container.read(source), 2);
      await tester.pump(interval);
      expect(container.read(source), 3);
    } finally {
      container.dispose();
    }
  });

  testWidgets('لا تحديث بلا مستمع ولو عاد التطبيق، ويُستدرك مرة عند فتح التبويب', (tester) async {
    final life = tester.binding.handleAppLifecycleStateChanged;
    life(AppLifecycleState.resumed);
    final container = ProviderContainer();
    var reads = 0;
    var disposed = 0;
    // مصدر يبقى محفوظاً بلا مستمع حتى لا تخفي الإزالة التلقائية أي تحديث زائد.
    final source = Provider<int>((ref) {
      ref.onDispose(() => disposed++);
      ref.refreshWhileShown(every: interval);
      return ++reads;
    });
    try {
      final first = container.listen(source, (_, _) {});
      final second = container.listen(source, (_, _) {});
      first.close();
      await tester.pump(interval);
      expect(container.read(source), 2);
      second.close();
      final before = disposed;
      await tester.pump(const Duration(minutes: 3));
      life(AppLifecycleState.inactive);
      life(AppLifecycleState.hidden);
      life(AppLifecycleState.inactive);
      life(AppLifecycleState.resumed);
      await tester.pump(const Duration(seconds: 1));
      expect(disposed, before);
      expect(reads, 2);
      container.listen(source, (_, _) {});
      await tester.pump(const Duration(milliseconds: 1));
      expect(container.read(source), 3);
      await tester.pump(const Duration(seconds: 1));
      expect(reads, 3);
    } finally {
      container.dispose();
      life(AppLifecycleState.resumed);
    }
  });

  testWidgets('مصدر نشأ في الخلفية ينتظر الرجوع ثم يعود إلى مواعيده', (tester) async {
    final life = tester.binding.handleAppLifecycleStateChanged;
    life(AppLifecycleState.resumed);
    life(AppLifecycleState.inactive);
    life(AppLifecycleState.hidden);
    final container = ProviderContainer();
    var reads = 0;
    final source = Provider<int>((ref) {
      ref.refreshWhileShown(every: interval);
      return ++reads;
    });
    try {
      container.listen(source, (_, _) {});
      await tester.pump(const Duration(minutes: 2));
      expect(container.read(source), 1);
      life(AppLifecycleState.inactive);
      life(AppLifecycleState.resumed);
      await tester.pump(const Duration(milliseconds: 1));
      expect(container.read(source), 2);
      await tester.pump(interval);
      expect(container.read(source), 3);
    } finally {
      container.dispose();
      life(AppLifecycleState.resumed);
    }
  });
}
