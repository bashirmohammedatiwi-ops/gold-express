import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// ما يقدر أن يسحبه الآن، على أزرق الرأس: في «مالي» وفي الرئيسية
class AvailableAmount extends StatelessWidget {
  const AvailableAmount(this.money, {super.key});
  final OwnMoney money;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          money.payeeName == null ? 'تقدر تسحب الآن' : 'وصل، ويخرج لشريكك',
          style: Texts.body.copyWith(color: Palette.onHeroMuted),
        ),
        FittedBox(
          child: Text(
            formatNumber(money.available),
            style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
          ),
        ),
      ],
    ),
  );
}

/// هل يطلب ماله الآن. القاعدة نفسها في «مالي» وفي الرئيسية، والسيرفر يحكم بها أيضاً
enum Withdrawal {
  open,

  /// ما وصل أقل مما نخرج به إليه
  tooLittle,

  /// لم يسجل صاحب الحساب من يستلم
  noReceiver,

  /// لا شيء يُسحب، أو له شريك يستلم عنه، أو طلب مفتوح، أو مستلم لم نوافق عليه بعد
  closed,
}

Withdrawal withdrawalOf(OwnMoney money, MemberNow now) {
  final OwnMoney(:available, :minimum, :open, :destination, :payeeName) = money;
  if (available <= 0 || payeeName != null || open != null || destination.waiting != null) {
    return Withdrawal.closed;
  }
  // الموظف يطلبه لمن سجله صاحب الحساب، ولا يستلمه هو
  if (now.job != MemberJob.owner && destination.receivers.isEmpty) return Withdrawal.noReceiver;
  // الحساب المتوقف يأخذ ما بقي له مهما قلّ
  return available >= minimum || !now.isMerchantActive ? Withdrawal.open : Withdrawal.tooLittle;
}
