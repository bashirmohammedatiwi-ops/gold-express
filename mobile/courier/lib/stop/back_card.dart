import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import '../store/heard_approvals.dart';
import '../store/phone_store.dart';

/// وافق التاجر: ما يستلمه من الزبون مع النقد. وإذا غيّر الزبون رأيه أخذها كلها
class BackCard extends ConsumerStatefulWidget {
  const BackCard(this.stop, this.back, {super.key});
  final WorkStop stop;
  final String back;

  @override
  ConsumerState<BackCard> createState() => _BackCardState();
}

class _BackCardState extends ConsumerState<BackCard> with Submitting {
  Future<void> _takesWhole() async {
    // لم يعرف السيرفر أنه سمعها، فيكفي أن ينساها هاتفه
    if (widget.stop.heard case final heard?) return ref.read(storeProvider).forgetApproval(heard);
    final isDone = await submit(
      () => ref.read(apiProvider).post('/shipments/${widget.stop.number}/amounts/whole'),
    );
    if (isDone && mounted) await ref.read(daySyncProvider.notifier).now();
  }

  @override
  Widget build(BuildContext context) => AppCard(
    tone: CardTone.good,
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
    children: [
      // قصيرة، فيبقى المبلغ الجديد تحتها ظاهراً في الهاتف الصغير
      Row(
        spacing: 10,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(widget.back, style: Texts.strong),
                const Text('استلمها منه، وتبقى معك', style: Texts.small),
              ],
            ),
          ),
          AppButton(
            'أخذها كلها',
            kind: ButtonKind.plain,
            isSmall: true,
            isBusy: isBusy,
            onPressed: _takesWhole,
          ),
        ],
      ),
      ?failureNotice,
    ],
  );
}
