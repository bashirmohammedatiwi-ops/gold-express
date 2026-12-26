import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'shipment_data.dart';

/// يلصق رسالة الزبون كما وصلته، فتتوزع على الحقول. وهو يراجعها قبل الحفظ
class MessageBox extends ConsumerStatefulWidget {
  const MessageBox({super.key, required this.onRead});
  final void Function(MessageReading message, List<OwnArea> areas) onRead;

  @override
  ConsumerState<MessageBox> createState() => _MessageBoxState();
}

class _MessageBoxState extends ConsumerState<MessageBox> with Submitting {
  final _message = TextEditingController();

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  Future<void> _read() async {
    late MessageReading message;
    late List<OwnArea> areas;
    final isRead = await submit(() async {
      areas = await ref.read(areasProvider.future);
      message = MessageReading.fromJson(
        await ref.read(apiProvider).post('/merchant-app/message-reading', {'text': _message.text}),
      );
    });
    if (!isRead || !mounted) return;
    _message.clear();
    widget.onRead(message, areas);
  }

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 12,
    children: [
      AppField(
        'أو الصق رسالة الزبون',
        controller: _message,
        lines: 4,
        error: errorOf('text'),
        onChanged: (_) => setState(() {}),
      ),
      ?failureNotice,
      AppButton(
        'رتّبها',
        icon: LucideIcons.clipboardPaste,
        kind: ButtonKind.plain,
        isBusy: isBusy,
        onPressed: _message.text.trim().isEmpty ? null : _read,
      ),
    ],
  );
}
