import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

/// ما يُعرض لحظة بعد التسليم
class Delivered {
  const Delivered({
    required this.name,
    required this.collected,
    required this.cash,
    required this.left,
    required this.next,
  });
  final String name;
  final int collected;

  /// صار معه، ومعها ما استلمه الآن
  final int cash;
  final int left;
  final String? next;
}

class DeliveredNow extends Notifier<Delivered?> {
  @override
  Delivered? build() => null;

  void show(Delivered delivered) => state = delivered;
  void clear() => state = null;
}

final deliveredNowProvider = NotifierProvider<DeliveredNow, Delivered?>(DeliveredNow.new);

/// لمحة «سلّمت فلان» فوق الشاشة التالية. النتيجة سُجلت قبلها، وأي لمسة تتخطاها
class DeliveredOver extends ConsumerWidget {
  const DeliveredOver({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final delivered = ref.watch(deliveredNowProvider);
    final clear = ref.read(deliveredNowProvider.notifier).clear;
    return Stack(
      fit: StackFit.expand,
      children: [
        child,
        if (delivered != null)
          Listener(
            behavior: HitTestBehavior.opaque,
            onPointerDown: (_) => clear(),
            child: _Moment(delivered, key: ObjectKey(delivered), onEnd: clear),
          ),
      ],
    );
  }
}

class _Moment extends StatefulWidget {
  const _Moment(this.delivered, {super.key, required this.onEnd});
  final Delivered delivered;
  final VoidCallback onEnd;

  @override
  State<_Moment> createState() => _MomentState();
}

class _MomentState extends State<_Moment> with SingleTickerProviderStateMixin {
  late final _time = AnimationController(vsync: this, duration: const Duration(milliseconds: 1200));
  late final _seen = TweenSequence([
    TweenSequenceItem(tween: Tween(begin: 0.0, end: 1.0), weight: 10),
    TweenSequenceItem(tween: ConstantTween(1.0), weight: 75),
    TweenSequenceItem(tween: Tween(begin: 1.0, end: 0.0), weight: 15),
  ]).animate(_time);
  late final _pop = CurvedAnimation(
    parent: _time,
    curve: const Interval(0, 0.3, curve: Curves.easeOutBack),
  );

  @override
  void initState() {
    super.initState();
    _time.forward().whenComplete(() {
      if (mounted) widget.onEnd();
    });
  }

  @override
  void dispose() {
    _pop.dispose();
    _time.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final Delivered(:name, :collected, :cash, :left, :next) = widget.delivered;
    return FadeTransition(
      opacity: _seen,
      child: Material(
        color: context.palette.hero,
        textStyle: Texts.body.copyWith(color: Palette.onHero),
        child: SafeArea(
          child: Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(30),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 420),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 12,
                  children: [
                    Center(
                      child: ScaleTransition(scale: _pop, child: const Stamp()),
                    ),
                    Semantics(
                      liveRegion: true,
                      child: Text(
                        'سلّمت $name',
                        textAlign: TextAlign.center,
                        style: Texts.title.copyWith(fontSize: 27, color: Palette.onHero),
                      ),
                    ),
                    Ticket(
                      stub: Column(
                        children: [
                          _Line('صار معك', formatNumber(cash)),
                          _Line('بقي لليوم', left == 0 ? 'لا شيء' : countParcels(left)),
                        ],
                      ),
                      children: [
                        StubAmount(
                          collected == 0 ? 'مدفوعة' : 'دخل نقدك',
                          collected == 0 ? 'بلا نقد' : formatNumber(collected),
                          color: context.palette.good,
                        ),
                      ],
                    ),
                    if (next != null)
                      Text(
                        'التالي: $next',
                        textAlign: TextAlign.center,
                        style: Texts.body.copyWith(color: Palette.onHeroMuted),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.label, this.value);
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      spacing: 12,
      children: [
        Expanded(
          child: Text(label, style: Texts.body.copyWith(color: context.palette.muted)),
        ),
        Text(value, style: Texts.strong),
      ],
    ),
  );
}
