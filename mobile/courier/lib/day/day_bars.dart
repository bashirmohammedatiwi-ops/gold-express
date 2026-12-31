import 'dart:async';

import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../store/phone_store.dart';
import 'day_sync.dart';
import 'work_day.dart';

/// فوق كل شاشة: «تراجع» لكل نتيجة سُجلت الآن، وتغيير لم يجب عنه، وأن الإنترنت انقطع
class DayBars extends ConsumerStatefulWidget {
  const DayBars({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<DayBars> createState() => _DayBarsState();
}

class _DayBarsState extends ConsumerState<DayBars> {
  /// آخر نتيجتين تكفيان: من يسجل ثالثة خلال عشر ثوانٍ لا يرجع إلى الأولى
  static const _most = 2;

  /// يظهر الشريط أو يختفي فيتحرك ما تحته، وإصبعه في طريقه إلى زر. ضغطته لا تقع على جاره
  static const _still = Duration(milliseconds: 500);

  Timer? _expiry;
  Timer? _moving;
  int _shown = 0;

  @override
  void dispose() {
    _expiry?.cancel();
    _moving?.cancel();
    super.dispose();
  }

  Future<void> _undo(RecordedResult result) async {
    final isUndone = await ref.read(storeProvider).undo(result, clock.now());
    if (!mounted) return;
    isUndone
        ? GoRouter.of(context).go('/day/${result.number}')
        : showToast(context, 'انتهت مهلة التراجع. كلّم المشرف ليصححها');
  }

  /// قد يكون الهاتف في جيبه، فيهتز لكل شحنة مرة
  void _nudge(WorkDay? before, WorkDay? day) {
    final known = {...?before?.toAnswer.map((stop) => stop.number)};
    if (day?.toAnswer.any((stop) => !known.contains(stop.number)) ?? false) {
      unawaited(HapticFeedback.vibrate());
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<WorkDay?>(workDayProvider, _nudge);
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
      if (day?.toAnswer.firstOrNull case final stop?) _AnswerBar(stop),
      for (final result in undoable.reversed.take(_most))
        _UndoBar(result, key: ValueKey(result.id), onUndo: () => _undo(result)),
    ];
    if (bars.length != _shown) {
      _shown = bars.length;
      _moving?.cancel();
      _moving = Timer(_still, () => setState(() => _moving = null));
    }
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
              child: AbsorbPointer(absorbing: _moving != null, child: widget.child),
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
    RecordedResult(:final feePaid?) => 'أخذت أجرة التوصيل ${formatNumber(feePaid)}',
    RecordedResult(:final postponedTo?) => 'الموعد ${formatDay(postponedTo)}',
    _ => result.reasonText ?? result.reason?.label ?? 'لم تُسلَّم',
  };

  @override
  Widget build(BuildContext context) => _ActionBar(
    LucideIcons.check,
    [_what, ?result.recipientName].join('، '),
    action: 'تراجع',
    onPressed: onUndo,
  );
}

class _AnswerBar extends StatelessWidget {
  const _AnswerBar(this.stop);
  final WorkStop stop;

  @override
  Widget build(BuildContext context) => _ActionBar(
    LucideIcons.bellRing,
    'تغيير لم تجب عنه، ${stop.name}',
    action: 'افتحه',
    onPressed: () => GoRouter.of(context).go('/day/${stop.number}'),
  );
}

class _ActionBar extends StatelessWidget {
  const _ActionBar(this.icon, this.text, {required this.action, required this.onPressed});
  final IconData icon;
  final String text;
  final String action;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Padding(
      padding: const EdgeInsetsDirectional.only(start: 18, end: 6),
      child: Row(
        spacing: 10,
        children: [
          Icon(icon, size: 20, color: Palette.gold),
          Expanded(
            child: Text(text, style: Texts.body.copyWith(color: Palette.onHero)),
          ),
          TextButton(
            onPressed: onPressed,
            style: TextButton.styleFrom(
              foregroundColor: Palette.gold,
              minimumSize: const Size(84, 52),
              textStyle: Texts.strong,
            ),
            child: Text(action),
          ),
        ],
      ),
    ),
  );
}
