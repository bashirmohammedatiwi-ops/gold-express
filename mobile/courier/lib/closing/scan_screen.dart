import 'dart:async';

import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import 'camera.dart';

/// يمسح ما يبقى معه واحدة بعد أخرى، والجواب تحت الكاميرا
class ScanScreen extends ConsumerStatefulWidget {
  const ScanScreen({super.key});

  @override
  ConsumerState<ScanScreen> createState() => _ScanScreenState();
}

class _ScanScreenState extends ConsumerState<ScanScreen> {
  /// الكاميرا تقرأ الملصق نفسه مرات وهو أمامها
  static const _sameLabel = Duration(seconds: 3);

  ({String code, DateTime at})? _last;
  bool _isBusy = false;
  ({String text, Tone tone})? _answer;

  Future<void> _read(String code) async {
    final now = clock.now();
    final last = _last;
    if (_isBusy || (last?.code == code && now.difference(last!.at) < _sameLabel)) return;
    _isBusy = true;
    try {
      final shown = await ref.read(apiProvider).post('/courier-app/shown', {'code': code});
      if (!mounted) return;
      final stop = ref.read(workDayProvider)?.stopOf(shown['number'] as String);
      unawaited(HapticFeedback.mediumImpact());
      _tell('${stop?.name ?? shown['number']} تبقى معك', Tone.good);
      if (mounted) await ref.read(daySyncProvider.notifier).now();
    } on ApiFailure catch (problem) {
      unawaited(HapticFeedback.vibrate());
      _tell(problem.message, Tone.bad);
    } finally {
      _isBusy = false;
      _last = (code: code, at: clock.now());
    }
  }

  void _tell(String text, Tone tone) {
    if (mounted) setState(() => _answer = (text: text, tone: tone));
  }

  @override
  Widget build(BuildContext context) {
    final day = ref.watch(workDayProvider);
    final done = day?.shown.length ?? 0;
    final left = day?.toShow.length ?? 0;
    return AppScreen(
      title: 'امسح ما يبقى معك',
      subtitle: '$done من ${done + left}',
      onBack: () => context.go('/closing'),
      footer: [
        AppButton(
          left == 0 ? 'مُسحت كلها' : 'انتهيت الآن',
          kind: left == 0 ? ButtonKind.gold : ButtonKind.plain,
          onPressed: () => context.go('/closing'),
        ),
      ],
      children: [
        ClipRRect(
          borderRadius: Corners.card,
          child: SizedBox(height: 320, child: ref.watch(cameraProvider)(_read)),
        ),
        Semantics(
          liveRegion: true,
          child: Notice(
            _answer?.text ?? 'وجّه الكاميرا إلى خطوط الملصق، واحدة واحدة.',
            tone: _answer?.tone ?? Tone.neutral,
          ),
        ),
      ],
    );
  }
}
