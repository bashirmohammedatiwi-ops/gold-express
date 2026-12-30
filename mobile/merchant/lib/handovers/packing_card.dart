import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../help/taking_photos.dart';
import 'handover_data.dart';

/// المندوب واقف عنده، ويرى تغليف واحدة ضعيفاً. يعيده، أو يرسلها وهو يعرف ما عليه
class PackingCard extends ConsumerStatefulWidget {
  const PackingCard(this.check, {super.key});
  final OwnPackingCheck check;

  @override
  ConsumerState<PackingCard> createState() => _PackingCardState();
}

class _PackingCardState extends ConsumerState<PackingCard> with Submitting {
  /// قد يكون زميله سبقه، أو ترك المندوب المكان، فيُقال له وتختفي البطاقة
  Future<void> _answer({required bool agrees, required String done}) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/pickup-checks/${widget.check.id}', {
        'agrees': agrees,
      }),
    );
    if (!mounted) return;
    refreshHandovers(ref);
    showToast(context, isDone ? done : failure?.message ?? '');
  }

  @override
  Widget build(BuildContext context) {
    final OwnPackingCheck(:number, :recipientName, :storeName, :courierName, :photoId) =
        widget.check;
    return AppCard(
      tone: CardTone.waiting,
      children: [
        const Text('تغليف ضعيف', style: Texts.title),
        Text(
          ['شحنة ${recipientName ?? number}', ?storeName, 'عند المندوب $courierName'].join('، '),
        ),
        if (recipientName != null) Text('رقم الشحنة $number', style: Texts.small),
        if (photoId != null)
          PhotoStrip([photoPath(photoId)])
        else
          const Text('الصورة في الطريق إليك.', style: Texts.small),
        const Text('إذا أرسلتها هكذا وتلفت بسبب التغليف، فلا تعويض عنها.'),
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            AppButton(
              'أعيد تغليفها',
              isBusy: isBusy,
              onPressed: () =>
                  _answer(agrees: false, done: 'أعطها للمندوب بعد تغليفها ليمسحها من جديد'),
            ),
            AppButton(
              'أرسلها هكذا',
              kind: ButtonKind.plain,
              onPressed: isBusy
                  ? null
                  : () => _answer(agrees: true, done: 'دخلت مع ما يأخذه المندوب'),
            ),
          ],
        ),
      ],
    );
  }
}
