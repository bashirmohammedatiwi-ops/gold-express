import 'dart:async';

import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../store/phone_store.dart';
import 'day_sync.dart';
import 'work_day.dart';

/// فوق كل شاشة: «تراجع» لكل نتيجة سُجلت الآن، وأن الإنترنت انقطع
class DayBars extends ConsumerStatefulWidget {
  const DayBars({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<DayBars> createState() => _DayBarsState();
}

class _DayBarsState extends ConsumerState<DayBars> {
  /// آخر نتيجتين تكفيان: من يسجل ثالثة خلال عشر ثوانٍ لا يرجع إلى الأولى
  static const _most = 2;

  Timer? _expiry;

  @override
  void dispose() {
    _expiry?.cancel();
    super.dispose();
  }

  Future<void> _undo(RecordedResult result) async {
    final isUndone = await ref.read(storeProvider).undo(result, clock.now());
    if (!mounted) return;
    isUndone
        ? GoRouter.of(context).go('/day/${result.number}')
        : showToast(context, 'انتهت مهلة التراجع. كلّم المشرف ليصححها');
  }

  @override
  Widget build(BuildContext context) {
    final failure = ref.watch(daySyncProvider);
    final day = ref.watch(workDayProvider);
    final now = clock.now();
    final undoable = [...?day?.results.where((one) => one.mayUndo(now))];
    _expiry?.cancel();
    if (undoable.isNotEmpty) {
      _expiry = Timer(undoable.first.releasedAt.difference(now), () => setState(() {}));
    }
    final bars = [
      if (failure != null) _LinkBar(failure, unsent: day?.unsent ?? 0),
      for (final result in undoable.reversed.take(_most))
        _UndoBar(result, key: ValueKey(result.id), onUndo: () => _undo(result)),
    ];
    // العمق نفسه دائماً، فلا تُبنى الشاشات من جديد مع ظهور الشريط
    return Material(
      color: Palette.day.ink,
      child: Column(
        children: [
          SafeArea(
            bottom: false,
            top: bars.isNotEmpty,
            child: Column(children: bars),
          ),
          Expanded(
            child: MediaQuery.removePadding(
              context: context,
              removeTop: bars.isNotEmpty,
              child: widget.child,
            ),
          ),
        ],
      ),
    );
  }
}

class _LinkBar extends StatelessWidget {
  const _LinkBar(this.failure, {required this.unsent});
  final ApiFailure failure;
  final int unsent;

  String get _text {
    // السيرفر أجاب ورفض، وليس الإنترنت
    if (failure.status != 0) return failure.message;
    return unsent == 0
        ? 'بلا إنترنت. أكمل عملك كالعادة'
        : 'بلا إنترنت. $unsent محفوظة في هاتفك، وتُرسل وحدها';
  }

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
      child: Row(
        spacing: 10,
        children: [
          const Icon(LucideIcons.wifiOff, size: 18, color: Palette.gold),
          Expanded(
            child: Text(_text, style: Texts.small.copyWith(color: Palette.onHero)),
          ),
        ],
      ),
    ),
  );
}

class _UndoBar extends StatelessWidget {
  const _UndoBar(this.result, {super.key, required this.onUndo});
  final RecordedResult result;
  final VoidCallback onUndo;

  String get _what => switch (result) {
    RecordedResult(:final collected?) when collected > 0 => 'استلمت ${formatNumber(collected)}',
    RecordedResult(result: CourierResult.deliver) => 'سُلّمت',
    RecordedResult(:final postponedTo?) => 'الموعد ${formatDay(postponedTo)}',
    _ => result.reason?.label ?? 'لم تُسلَّم',
  };

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Padding(
      padding: const EdgeInsetsDirectional.only(start: 18, end: 6),
      child: Row(
        spacing: 10,
        children: [
          const Icon(LucideIcons.check, size: 20, color: Palette.gold),
          Expanded(
            child: Text(
              [_what, ?result.recipientName].join('، '),
              style: Texts.body.copyWith(color: Palette.onHero),
            ),
          ),
          TextButton(
            onPressed: onUndo,
            style: TextButton.styleFrom(
              foregroundColor: Palette.gold,
              minimumSize: const Size(84, 52),
              textStyle: Texts.strong,
            ),
            child: const Text('تراجع'),
          ),
        ],
      ),
    ),
  );
}
