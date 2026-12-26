import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'past_days.dart';

/// يكتب ما حدث بكلماته، ويصل قضية النقص
class ObjectionForm extends ConsumerStatefulWidget {
  const ObjectionForm(this.closingId, {super.key});
  final int closingId;

  static Future<void> show(BuildContext context, int closingId) =>
      showSheet<void>(context, title: 'أعترض على العدّ', child: ObjectionForm(closingId));

  @override
  ConsumerState<ObjectionForm> createState() => _ObjectionFormState();
}

class _ObjectionFormState extends ConsumerState<ObjectionForm> with Submitting {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final isSent = await submit(
      () => ref.read(apiProvider).post('/courier-app/closings/${widget.closingId}/objection', {
        'note': _note.text.trim(),
      }),
    );
    if (!isSent || !mounted) return;
    ref.invalidate(pastDaysProvider);
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      AppField('ماذا حدث؟', controller: _note, lines: 3, error: errorOf('note')),
      ?failureNotice,
      AppButton('أرسل الاعتراض', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _send),
    ],
  );
}
