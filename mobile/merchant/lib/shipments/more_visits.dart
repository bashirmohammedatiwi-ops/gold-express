import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'asking_change.dart';

/// زيارة أخرى، أو إيقافها ورجوعها
class MoreVisits extends ConsumerStatefulWidget {
  const MoreVisits(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  ConsumerState<MoreVisits> createState() => _MoreVisitsState();
}

class _MoreVisitsState extends ConsumerState<MoreVisits> with Submitting, AskingChange {
  Future<void> _visit() async {
    final OwnChangeDates(:from, :until) = widget.shipment.dates;
    final day = await pickDay(context, from: from, until: until);
    if (day != null) await askChange(widget.shipment, ChangeKind.date, day);
  }

  Future<void> _stop(String? why) async {
    final isSure = await showSheet<bool>(
      context,
      title: 'نوقفها ونرجعها إليك؟',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          if (why != null) Text(why, style: Texts.body),
          AppButton(
            'نعم، أوقفها',
            kind: ButtonKind.danger,
            onPressed: () => Navigator.pop(context, true),
          ),
          AppButton('لا', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
        ],
      ),
    );
    if (isSure ?? false) await askChange(widget.shipment, ChangeKind.cancel, null);
  }

  @override
  Widget build(BuildContext context) {
    final visit = widget.shipment.optionOf(ChangeKind.date);
    final stop = widget.shipment.optionOf(ChangeKind.cancel);
    if (visit == null && stop == null) return const SizedBox.shrink();
    return Disclosure(
      stop == null
          ? 'زيارة أخرى'
          : visit == null
          ? 'إيقاف الشحنة'
          : 'زيارة أخرى، أو إيقاف الشحنة',
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            ?failureNotice,
            if (visit != null)
              AppButton(
                'اطلب زيارة أخرى',
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: _visit,
              ),
            if (stop != null)
              AppButton(
                'أوقف الشحنة',
                kind: ButtonKind.danger,
                isBusy: isBusy,
                onPressed: () => _stop(stop.why),
              ),
          ],
        ),
      ],
    );
  }
}
