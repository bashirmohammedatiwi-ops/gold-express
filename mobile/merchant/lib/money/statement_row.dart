import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// كشف في قائمة: رقمه، وحاله ويومه، وصافيه
class StatementRow extends StatelessWidget {
  const StatementRow(this.payout, {super.key});
  final OwnPayout payout;

  @override
  Widget build(BuildContext context) {
    final OwnPayout(:id, :status, :amount, :lineCount, :paidAt, :at, :ownerBy) = payout;
    return LineRow(
      title: 'كشف $id',
      note: [
        ownerBy == null ? status.label : 'متوقف',
        countParcels(lineCount),
        formatDate(paidAt ?? at),
      ].join('، '),
      mark: Dot(switch (status) {
        PayoutStatus.paid => Tone.good,
        PayoutStatus.rejected => Tone.bad,
        PayoutStatus.cancelled || PayoutStatus.unknown => Tone.neutral,
        _ => Tone.warn,
      }),
      aside: Text(formatNumber(amount), style: Texts.strong),
      onTap: () => context.push('/money/statements/$id'),
    );
  }
}
