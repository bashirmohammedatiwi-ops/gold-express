import 'package:dahab_kit/dahab_kit.dart';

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

/// اسم المبلغ الجاهز: يخرج لشريكه أو له
String availableLabel(OwnMoney money) =>
    money.payeeName == null ? 'تقدر تسحب الآن' : 'وصل، ويخرج لشريكك';

/// السحب شاشة كاملة، من «مالي» ومن الرئيسية
const withdrawPath = '/money/withdraw';

const payoutMethods = [PayoutMethod.atBranch, PayoutMethod.sent];

String payoutWay(PayoutMethod method, String branchName) =>
    method == PayoutMethod.sent ? 'نرسله إليك نقداً' : 'من $branchName، نقداً';
