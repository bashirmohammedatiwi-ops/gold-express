import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// كشف في قائمة: رقمه ويومه، وصافيه، وحاله
class StatementRow extends StatelessWidget {
  const StatementRow(this.payout, {super.key});
  final OwnPayout payout;

  @override
  Widget build(BuildContext context) => LineRow(
    title: 'كشف ${payout.id}: ${formatNumber(payout.amount)}',
    note: '${formatMoment(payout.paidAt ?? payout.at)}، الشحنات: ${formatNumber(payout.lineCount)}',
    aside: StatementPill(payout),
    onTap: () => context.push('/money/statements/${payout.id}'),
  );
}

class StatementPill extends StatelessWidget {
  const StatementPill(this.payout, {super.key});
  final OwnPayout payout;

  @override
  Widget build(BuildContext context) => payout.ownerBy != null
      ? const Pill('متوقف', tone: PillTone.waiting)
      : Pill(
          payout.status.label,
          tone: switch (payout.status) {
            PayoutStatus.paid => PillTone.good,
            PayoutStatus.rejected => PillTone.bad,
            PayoutStatus.cancelled || PayoutStatus.unknown => PillTone.plain,
            _ => PillTone.moving,
          },
        );
}
