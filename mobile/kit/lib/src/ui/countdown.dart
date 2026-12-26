import 'dart:async';

import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// ما بقي من مهلة، ثانية بعد ثانية. عند انتهائها ينادي onEnd مرة
class Countdown extends StatefulWidget {
  const Countdown(this.until, {super.key, required this.onEnd});
  final DateTime until;
  final VoidCallback onEnd;

  @override
  State<Countdown> createState() => _CountdownState();
}

class _CountdownState extends State<Countdown> {
  late final Timer _timer;

  Duration get _left => widget.until.difference(DateTime.now());

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => _tick());
  }

  void _tick() {
    setState(() {});
    if (_left <= Duration.zero) {
      _timer.cancel();
      widget.onEnd();
    }
  }

  @override
  void dispose() {
    _timer.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final left = _left.isNegative ? Duration.zero : _left;
    String two(int value) => '$value'.padLeft(2, '0');
    final shown = [
      if (left.inHours > 0) two(left.inHours),
      two(left.inMinutes % 60),
      two(left.inSeconds % 60),
    ].join(':');
    return Semantics(
      label: 'باقي ${left.inMinutes} دقيقة',
      excludeSemantics: true,
      child: Text(
        shown,
        textDirection: TextDirection.ltr,
        style: Texts.strong.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
      ),
    );
  }
}
