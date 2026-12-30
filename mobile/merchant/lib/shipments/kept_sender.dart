import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../session/me.dart';
import 'kept_shipments.dart';

/// يرسل ما كُتب بلا إنترنت من أي شاشة، ولو كانت شاشة الدخول
class KeptSender extends ConsumerStatefulWidget {
  const KeptSender({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<KeptSender> createState() => _KeptSenderState();
}

class _KeptSenderState extends ConsumerState<KeptSender> {
  static const _every = Duration(seconds: 20);
  late final _life = AppLifecycleListener(onResume: _send);
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _life;
  }

  @override
  void dispose() {
    _timer?.cancel();
    _life.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final isAnySent = await ref.read(keptShipmentsProvider.notifier).send();
    if (isAnySent && mounted) refreshReadyShipments(ref);
  }

  /// لا مؤقت بلا شيء ينتظر
  void _follow(AsyncValue<List<KeptShipment>> kept) {
    final isWaiting = kept.value?.any((one) => one.problem == null) ?? false;
    if (!isWaiting) {
      _timer?.cancel();
      _timer = null;
    } else {
      _timer ??= Timer.periodic(_every, (_) => _send());
    }
  }

  @override
  Widget build(BuildContext context) {
    ref
      ..listen(keptShipmentsProvider, (_, kept) => _follow(kept))
      ..listen(meProvider, (_, me) => me.hasValue ? _send() : null);
    return widget.child;
  }
}
