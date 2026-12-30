import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'label_sizes.dart';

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
      title: 'مقاس الملصق',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          if (store != null)
            Text('كل الشحنات الجاهزة في $store، بما فيها المطبوع سابقاً.', style: Texts.strong),
          const Text(
            'اختر المقاس لتنزيل ملف PDF ومشاركته مع الطابعة. فتح الملف لا يؤكد الطباعة.',
            style: Texts.small,
          ),
          LabelSizes(onChoose: (paper) => Navigator.pop(context, paper)),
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
