import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';

/// مشاركة ملف لا تعني أن الورق خرج من الطابعة.
class PrintLabels extends ConsumerStatefulWidget {
  const PrintLabels(this.which, {super.key, this.storeName, this.canPrint});
  final bool Function()? canPrint;
  final Map<String, Object?> which;
  final String? storeName;

  @override
  ConsumerState<PrintLabels> createState() => _PrintLabelsState();
}

class _PrintLabelsState extends ConsumerState<PrintLabels> with Submitting {
  Future<void> _choosePaper() async {
    if (widget.canPrint?.call() == false) return;
    final member = ref.read(workplaceProvider);
    final which = widget.which;
    final store = widget.storeName;
    final paper = await showSheet<LabelPaper>(
      context,
      title: 'ورق الطباعة',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          if (store != null)
            Text('كل الشحنات الجاهزة في $store، بما فيها المطبوع سابقاً.', style: Texts.strong),
          const Text(
            'اختر الورق ثم شارك ملف PDF مع الطابعة. فتح الملف لا يؤكد الطباعة.',
            style: Texts.small,
          ),
          AppButton(
            'ملصقات 10 × 15 سم',
            icon: LucideIcons.printer,
            onPressed: () => Navigator.pop(context, LabelPaper.label),
          ),
          AppButton(
            'ورق A4 · أربعة ملصقات',
            kind: ButtonKind.plain,
            onPressed: () => Navigator.pop(context, LabelPaper.a4),
          ),
        ],
      ),
    );
    if (!mounted ||
        paper == null ||
        widget.canPrint?.call() == false ||
        member != ref.read(workplaceProvider) ||
        widget.which['numbers'] != which['numbers'] ||
        widget.which['storeId'] != which['storeId']) {
      return;
    }
    await submit(
      () =>
          takeFile(ref.read(apiProvider), '/merchant-app/labels', {...which, 'paper': paper.code}),
    );
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      ?failureNotice,
      AppButton(
        widget.canPrint != null
            ? 'اطبع المحدد'
            : widget.which.containsKey('numbers')
            ? 'اطبع الملصق'
            : 'اطبعها كلها',
        icon: LucideIcons.printer,
        kind: ButtonKind.plain,
        isBusy: isBusy,
        onPressed: _choosePaper,
      ),
    ],
  );
}
