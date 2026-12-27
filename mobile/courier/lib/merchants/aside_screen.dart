import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/while_shown.dart';
import 'count.dart';
import 'follows_count.dart';
import 'seal_screen.dart';
import 'weak_screen.dart';

/// شحنة واحدة وقفت خارج العدد. تُغلق وحدها إلى العد عندما ينتهي أمرها
class AsideScreen extends ConsumerStatefulWidget {
  const AsideScreen(this.id, this.number, {super.key});
  final int id;
  final String number;

  @override
  ConsumerState<AsideScreen> createState() => _AsideScreenState();
}

class _AsideScreenState extends ConsumerState<AsideScreen> with WhileShown, FollowsCount {
  @override
  int get countId => widget.id;

  void _backToCount() => context.go('/merchants/counts/${widget.id}');

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(countProvider(widget.id));
    final check = value.value?.aside.where((one) => one.number == widget.number).firstOrNull;
    return switch (check) {
      PickupCheck(needsPhoto: true) => SealScreen(check, count: count, onDone: _backToCount),
      PickupCheck(kind: PickupCheckKind.packing) => WeakScreen(
        check,
        count: count,
        onDone: _backToCount,
      ),
      PickupCheck(:final seal, :final value?) => _Other(
        title: check.name,
        text: 'قيمتها ${formatNumber(value)}، والختم $seal. ننتظر موافقة المدير، ولا تأخذها قبلها.',
        onBack: _backToCount,
      ),
      _ => _Other(
        title: 'خارج العدد',
        text: value.isLoading ? 'لحظة…' : 'انتهى أمرها. ارجع إلى العد.',
        onBack: _backToCount,
      ),
    };
  }
}

/// لا شيء عليه هنا إلا أن يكمل غيرها
class _Other extends StatelessWidget {
  const _Other({required this.title, required this.text, required this.onBack});
  final String title;
  final String text;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: title,
    onBack: onBack,
    footer: [AppButton('أكمل مسح غيرها', onPressed: onBack)],
    children: [Notice(text, tone: Tone.warn)],
  );
}
