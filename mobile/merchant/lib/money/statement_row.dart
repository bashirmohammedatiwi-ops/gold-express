import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// التوقف بانتظار صاحب الحساب خاص بالطلب المفتوح. الحكم للنتيجة النهائية متى وصلت.
extension PayoutDisplay on OwnPayout {
  bool get isOngoing => switch (status) {
    PayoutStatus.requested ||
    PayoutStatus.reviewed ||
    PayoutStatus.approved ||
    PayoutStatus.out => true,
    _ => false,
  };

  bool get isPaused => isOngoing && ownerBy != null;

  String get stateLabel => isPaused
      ? 'متوقف'
      : status == PayoutStatus.unknown
      ? 'حالة غير معروفة'
      : status.label;

  Color amountColor(Palette palette) => switch (status) {
    PayoutStatus.paid => palette.good,
    PayoutStatus.rejected => palette.bad,
    PayoutStatus.cancelled || PayoutStatus.unknown => palette.muted,
    _ => palette.goldText,
  };
}

/// لكشف ملغى مبلغ أيضاً، لكنه ليس دفعة وصلت للتاجر.
class StatementRow extends StatelessWidget {
  const StatementRow(this.payout, {super.key});
  final OwnPayout payout;

  @override
  Widget build(BuildContext context) {
    final OwnPayout(:id, :amount, :lineCount, :paidAt, :at) = payout;
    final state = payout.stateLabel;
    final date = formatDate(paidAt ?? at);
    final parcels = countParcels(lineCount);
    final tint = payout.amountColor(context.palette);
    void open() => context.push('/money/statements/$id');
    return Semantics(
      button: true,
      excludeSemantics: true,
      onTap: open,
      label: 'كشف $id، $state، ${formatNumber(amount)} دينار، $parcels، $date',
      child: InkWell(
        onTap: open,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 13),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 5,
            children: [
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                crossAxisAlignment: WrapCrossAlignment.center,
                spacing: 10,
                runSpacing: 3,
                children: [
                  Text('كشف $id', style: Texts.strong),
                  Text(
                    formatNumber(amount),
                    textDirection: TextDirection.ltr,
                    style: Texts.figure.copyWith(fontSize: 20, color: tint),
                  ),
                ],
              ),
              Wrap(
                alignment: WrapAlignment.spaceBetween,
                spacing: 8,
                runSpacing: 3,
                children: [
                  Text(
                    '$state · $parcels',
                    style: Texts.small.copyWith(color: tint, fontWeight: FontWeight.w700),
                  ),
                  Text(date, style: Texts.small.copyWith(color: context.palette.muted)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
