import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import 'money_data.dart';
import 'part_screen.dart';
import 'withdrawal.dart';
import 'wallet_privacy.dart';

/// يطلب ماله: المبلغ كله، ومن أين ومتى ولمن. الجزء والطريقة لمن يريد غير المعتاد
class WithdrawScreen extends ConsumerWidget {
  const WithdrawScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(walletHiddenProvider)) return HiddenWallet(onBack: () => _leave(context));
    final found = ref.watch(ownMoneyProvider);
    if (found.value case final money? when withdrawalOf(money, ref.watch(nowProvider)) == .open) {
      return _Withdraw(money);
    }
    return AppScreen(
      title: 'اطلب المبلغ',
      isBlue: true,
      onBack: () => _leave(context),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(ownMoneyProvider),
          builder: (money) => Milestone(
            money.open == null ? 'لا مبلغ تطلبه الآن' : 'لك طلب لم ينتهِ بعد',
            stamp: const Stamp.waiting(),
            text: 'تجد السبب في «المال».',
          ),
        ),
      ],
    );
  }
}

void _leave(BuildContext context) => context.canPop() ? context.pop() : context.go('/money');

class _Withdraw extends ConsumerStatefulWidget {
  const _Withdraw(this.money);
  final OwnMoney money;

  @override
  ConsumerState<_Withdraw> createState() => _WithdrawState();
}

class _WithdrawState extends ConsumerState<_Withdraw> with Submitting {
  /// رقم الطلب نفسه إذا انقطع الاتصال وأُعيد، فلا يُسجل طلبان
  final _requestId = const Uuid().v4();
  late PayoutMethod _method = widget.money.destination.method;
  bool _isPart = false;

  void _showPart(bool isOn) => setState(() {
    _isPart = isOn;
    failure = null;
  });

  /// null: كل ما هو جاهز لحظة وصول الطلب
  Future<void> _send(int? amount) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/payouts', {
        'requestId': _requestId,
        'amount': amount,
        'method': _method.code,
      }),
    );
    if (!mounted) return;
    refreshMoney(ref);
    if (isDone) context.go('/money');
  }

  Future<void> _chooseMethod() async {
    final chosen = await showSheet<PayoutMethod>(
      context,
      title: 'كيف تستلمه؟',
      child: _Methods(_method, branchName: widget.money.branchName),
    );
    if (chosen != null && mounted) setState(() => _method = chosen);
  }

  @override
  Widget build(BuildContext context) {
    final money = widget.money;
    if (_isPart) {
      return PartScreen(
        money,
        failure: failureNotice,
        onBack: () => _showPart(false),
        onSend: _send,
      );
    }
    final OwnMoney(:available, :minimum, :branchName, :replyBy, :destination) = money;
    return AppScreen(
      title: 'اطلب المبلغ',
      isBlue: true,
      onBack: () => _leave(context),
      footer: [SlideToConfirm('اطلب ${formatNumber(available)}', onConfirmed: () => _send(null))],
      children: [
        ?failureNotice,
        Ticket(
          stub: Column(
            children: [
              FactRow(
                'كيف',
                payoutWay(_method, branchName),
                // الموظف يطلبه كما سجله صاحب الحساب
                onTap: ref.watch(nowProvider).job == MemberJob.owner ? _chooseMethod : null,
              ),
              FactRow(
                'المستلم',
                destination.receivers.isEmpty
                    ? 'من يحضر، باسمه في هويته'
                    : destination.receivers.join('، أو '),
              ),
              FactRow('نرد عليك', 'حتى ${formatMoment(replyBy)}'),
            ],
          ),
          children: [
            Text('يصلك', style: Texts.body.copyWith(color: context.palette.muted)),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Text(formatNumber(available), style: Texts.figure.copyWith(fontSize: 50)),
            ),
            const SizedBox(height: 6),
            if (available > minimum)
              ChoiceChips(
                options: const [(false, 'كل المبلغ'), (true, 'جزء منه')],
                chosen: false,
                onChoose: _showPart,
              ),
          ],
        ),
      ],
    );
  }
}

class _Methods extends StatelessWidget {
  const _Methods(this.chosen, {required this.branchName});
  final PayoutMethod chosen;
  final String branchName;

  @override
  Widget build(BuildContext context) => Column(
    spacing: 10,
    children: [
      for (final method in payoutMethods)
        ChoiceRow(
          payoutWay(method, branchName),
          isChosen: method == chosen,
          onTap: () => Navigator.pop(context, method),
        ),
    ],
  );
}
