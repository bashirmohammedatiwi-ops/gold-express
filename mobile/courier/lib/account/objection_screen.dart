import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'past_days.dart';

/// يكتب ما حدث بكلماته، ويصل قضية النقص
class ObjectionScreen extends ConsumerStatefulWidget {
  const ObjectionScreen(this.closingId, {super.key});
  final int closingId;

  @override
  ConsumerState<ObjectionScreen> createState() => _ObjectionScreenState();
}

class _ObjectionScreenState extends ConsumerState<ObjectionScreen> with Submitting {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  void _back() => context.go('/account');

  Future<void> _send() async {
    final isSent = await submit(
      () => ref.read(apiProvider).post('/courier-app/closings/${widget.closingId}/objection', {
        'note': _note.text.trim(),
      }),
    );
    if (!isSent || !mounted) return;
    ref.invalidate(pastDaysProvider);
    _back();
  }

  @override
  Widget build(BuildContext context) {
    final about = [
      for (final past in ref.watch(pastDaysProvider).value?.items ?? const <OwnPastDay>[])
        for (final closing in past.closings)
          if (closing.id == widget.closingId) (past.day, formatNumber(closing.difference.abs())),
    ].firstOrNull;
    return AppScreen(
      title: about == null
          ? 'أعترض على العدّ'
          : '${formatDay(about.$1)}، ${formatWeekday(about.$1)}',
      subtitle: about == null ? null : 'ناقص ${about.$2}',
      onBack: _back,
      footer: [
        ?failureNotice,
        AppButton('أرسل الاعتراض', isBusy: isBusy, onPressed: _send),
      ],
      children: [
        if (about != null)
          Text('عدّ المحاسب أقل من المطلوب بـ${about.$2}. لا يُخصم منك شيء قبل القرار.'),
        AppField('ماذا حدث؟', controller: _note, lines: 3, error: errorOf('note')),
      ],
    );
  }
}
