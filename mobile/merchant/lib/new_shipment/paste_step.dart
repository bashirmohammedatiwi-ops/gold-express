import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/shipment_data.dart';

/// يلصق رسالة الزبون كما وصلته، فتمتلئ منها خانات الطلب ويراجعها
class PasteStep extends ConsumerStatefulWidget {
  const PasteStep({super.key, required this.ways, required this.onRead, required this.onBack});
  final Widget ways;
  final void Function(String text, MessageReading message, List<OwnArea> areas) onRead;
  final VoidCallback onBack;

  @override
  ConsumerState<PasteStep> createState() => _PasteStepState();
}

class _PasteStepState extends ConsumerState<PasteStep> with Submitting {
  final _message = TextEditingController();

  /// ما نُسخ وليس فيه رقم هاتف ليس رسالة زبون، فلا يُعرض ولا يُرسل
  static const _phoneDigits = 10;

  @override
  void initState() {
    super.initState();
    _takeCopied();
  }

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  Future<void> _takeCopied() async {
    try {
      final copied = (await Clipboard.getData(Clipboard.kTextPlain))?.text ?? '';
      if (!mounted || _message.text.isNotEmpty) return;
      if (digitsOf(copied).length >= _phoneDigits) setState(() => _message.text = copied);
    } on PlatformException {
      // المتصفح لم يسمح بقراءة المنسوخ، فيلصقه بنفسه
    }
  }

  Future<void> _read() async {
    final text = _message.text;
    late MessageReading message;
    late List<OwnArea> areas;
    final isRead = await submit(() async {
      areas = await ref.read(areasProvider.future);
      message = MessageReading.fromJson(
        await ref.read(apiProvider).post('/merchant-app/message-reading', {'text': text}),
      );
    });
    if (isRead && mounted) widget.onRead(text, message, areas);
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'طلب جديد',
    onBack: widget.onBack,
    below: widget.ways,
    footer: [
      ?failureNotice,
      AppButton(
        'املأ الطلب منها',
        icon: LucideIcons.check,
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _message.text.trim().isEmpty ? null : _read,
      ),
    ],
    children: [
      AppField(
        'رسالة الزبون',
        controller: _message,
        lines: 6,
        error: errorOf('text'),
        hint: 'نأخذ منها الهاتف والاسم والعنوان والمبلغ، وتراجعها قبل الحفظ.',
        onChanged: (_) => setState(() {}),
      ),
    ],
  );
}
