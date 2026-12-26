import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

/// ملصقات ما لم نستلمه بعد: شحنة واحدة، أو كل الجاهز في متجر
class PrintLabels extends ConsumerStatefulWidget {
  const PrintLabels(this.which, {super.key});
  final Map<String, Object?> which;

  @override
  ConsumerState<PrintLabels> createState() => _PrintLabelsState();
}

class _PrintLabelsState extends ConsumerState<PrintLabels> with Submitting {
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      ?failureNotice,
      AppButton(
        widget.which.containsKey('numbers') ? 'اطبع الملصق' : 'اطبع الملصقات كلها',
        icon: LucideIcons.printer,
        kind: ButtonKind.plain,
        isBusy: isBusy,
        onPressed: () =>
            submit(() => takeFile(ref.read(apiProvider), '/merchant-app/labels', widget.which)),
      ),
    ],
  );
}
