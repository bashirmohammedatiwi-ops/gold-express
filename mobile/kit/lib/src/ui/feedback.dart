import 'package:clock/clock.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import 'button.dart';
import 'diamond.dart';
import 'ground.dart';
import 'theme.dart';

enum Tone {
  neutral,
  good,
  warn,
  bad;

  /// أرضيته، وما يُكتب عليها
  (Color, Color) colors(Palette palette) => switch (this) {
    neutral => (palette.tint, palette.link),
    good => (palette.goodWash, palette.good),
    warn => (palette.goldWash, palette.goldText),
    bad => (palette.badWash, palette.bad),
  };
}

/// معيّن الحالة الصغير. بجانبه دائماً نص يقول الحالة نفسها
class Dot extends StatelessWidget {
  const Dot(this.tone, {super.key});
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Diamond(
      side: 10,
      color: switch (tone) {
        Tone.good => palette.good,
        Tone.warn => Palette.gold,
        Tone.bad => palette.bad,
        Tone.neutral => Colors.transparent,
      },
      edge: tone == Tone.neutral ? BorderSide(color: palette.controlLine, width: 1.6) : null,
    );
  }
}

class Notice extends StatelessWidget {
  const Notice(this.text, {super.key, this.tone = Tone.neutral, this.action});
  final String text;
  final Tone tone;

  /// ما يُفعل بما قيل، في سطره نفسه
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final (fill, color) = switch (tone) {
      Tone.neutral when Ground.of(context).isBlue => (Ground.veil, Palette.onHero),
      _ => tone.colors(palette),
    };
    return Semantics(
      liveRegion: tone == Tone.bad,
      child: DecoratedBox(
        decoration: BoxDecoration(color: fill, borderRadius: Shape.control),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              Expanded(
                child: Text(text, style: Texts.body.copyWith(color: color)),
              ),
              if (action case final action?)
                Ground(isBlue: tone == Tone.neutral && Ground.of(context).isBlue, child: action),
            ],
          ),
        ),
      ),
    );
  }
}

/// ما يُقرأ من السيرفر: انتظار، أو خطأ معه إعادة، أو المحتوى
class Loaded<T> extends StatelessWidget {
  const Loaded(this.value, {super.key, required this.onRetry, required this.builder});

  final AsyncValue<T> value;
  final VoidCallback onRetry;
  final Widget Function(T data) builder;

  @override
  Widget build(BuildContext context) => switch (value) {
    // ما قُرئ من قبل يبقى ظاهراً أثناء التجديد. وقد يكون المقروء null
    AsyncValue(hasValue: true, :final value) => builder(value as T),
    AsyncValue(:final error?) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 48),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        spacing: 14,
        children: [
          Text(error is ApiFailure ? error.message : 'حدث خطأ', textAlign: TextAlign.center),
          AppButton('حاول مرة ثانية', kind: ButtonKind.plain, isSmall: true, onPressed: onRetry),
        ],
      ),
    ),
    _ => const Padding(
      padding: EdgeInsets.symmetric(vertical: 64),
      child: Center(child: CircularProgressIndicator()),
    ),
  };
}

/// ما قُرئ من قبل يبقى على الشاشة حين ينقطع الإنترنت، فنقول إنه قديم. رقم قديم بلا كلمة يُصدَّق.
/// [since] وقته إذا عرفناه
Widget? staleNotice(
  AsyncValue<Object?> value, {
  required VoidCallback onRetry,
  String? since,
}) =>
    value.hasError && value.hasValue
    ? Notice(
        'تعذّر التحديث. ما تراه ${since == null ? 'قد يكون قديماً' : 'من $since'}.',
        tone: Tone.bad,
        action: AppButton(
          'حاول مرة ثانية',
          kind: ButtonKind.plain,
          isSmall: true,
          onPressed: onRetry,
        ),
      )
    : null;

/// ما ظهر مع الانتقال نفسه يبقى، كسطر حفظ يعود به إلى القائمة
const _withTheMove = Duration(milliseconds: 500);
DateTime? _toastShownAt;

void showToast(BuildContext context, String text) {
  _toastShownAt = clock.now();
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text, textAlign: TextAlign.center)));
}

/// سطر عن شاشة تركها يُقرأ على غيرها كأنه عنها، فيذهب معها
class ToastsStayBehind extends StatefulWidget {
  const ToastsStayBehind({super.key, required this.moves, required this.child});

  /// تنبّه كلما انتقل إلى شاشة
  final Listenable moves;
  final Widget child;

  @override
  State<ToastsStayBehind> createState() => _ToastsStayBehindState();
}

class _ToastsStayBehindState extends State<ToastsStayBehind> {
  @override
  void initState() {
    super.initState();
    widget.moves.addListener(_moved);
  }

  @override
  void dispose() {
    widget.moves.removeListener(_moved);
    super.dispose();
  }

  void _moved() {
    final shownAt = _toastShownAt;
    if (shownAt == null || clock.now().difference(shownAt) < _withTheMove) return;
    _toastShownAt = null;
    ScaffoldMessenger.of(context).clearSnackBars();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
