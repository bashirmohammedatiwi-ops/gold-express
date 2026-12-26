import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'record.dart';

/// تالفة أو محتواها خطأ: لا يأخذ مالاً، ويكتب ما رآه لتُفتح قضيتها
class FlawScreen extends ConsumerStatefulWidget {
  const FlawScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<FlawScreen> createState() => _FlawScreenState();
}

class _FlawScreenState extends ConsumerState<FlawScreen> with Recording {
  static const _kinds = [
    ('تالفة أو ناقصة', FailureReason.damagedOrMissing),
    ('محتوى خطأ', FailureReason.wrongContent),
  ];

  final _seen = TextEditingController();
  late FailureReason _reason = FailureReason.damagedOrMissing;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final asked = GoRouterState.of(context).uri.queryParameters['reason'];
    if (asked != null) _reason = FailureReason.of(asked);
  }

  @override
  void dispose() {
    _seen.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => OfStop(
    widget.number,
    builder: (context, day, stop) => AppScreen(
      title: 'تالفة أو محتوى خطأ',
      subtitle: stop.name,
      onBack: () => context.go('/day/${stop.number}'),
      footer: [
        AppButton(
          'سجّلها وأكمل غيرها',
          kind: ButtonKind.gold,
          onPressed: _seen.text.trim().isEmpty
              ? null
              : () => record(
                  stop,
                  CourierResult.failAttempt,
                  reason: _reason,
                  note: _seen.text.trim(),
                ),
        ),
      ],
      children: [
        const Notice('لا تأخذ المبلغ. تعود معك إلى الفرع، ونفتح قضيتها.', tone: Tone.bad),
        Row(
          spacing: 10,
          children: [
            for (final (label, reason) in _kinds)
              Expanded(
                child: AppButton(
                  label,
                  kind: reason == _reason ? ButtonKind.brand : ButtonKind.plain,
                  onPressed: () => setState(() => _reason = reason),
                ),
              ),
          ],
        ),
        AppCard(
          children: [
            AppField(
              'ماذا رأيت؟',
              controller: _seen,
              lines: 3,
              hint: 'مثال: العلبة مفتوحة، والكوب مكسور',
              onChanged: (_) => setState(() {}),
            ),
          ],
        ),
      ],
    ),
  );
}
