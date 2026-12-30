import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../business/tools.dart';
import '../home/where_now.dart';
import '../session/me.dart';
import 'balance_card.dart';
import 'money_data.dart';
import 'money_path.dart';
import 'old_balance_card.dart';
import 'old_balance_data.dart';
import 'open_request.dart';
import 'place_screen.dart';
import 'statement_row.dart';
import 'withdrawal.dart';
import 'wallet_privacy.dart';

/// مالي: كم يسحب الآن ومن كم، ثم أين الباقي، ثم آخر الكشوف
class MoneyScreen extends ConsumerWidget {
  const MoneyScreen({super.key});

  /// يكفي لأول نظرة، والباقي في القائمة
  static const _most = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(walletHiddenProvider)) return const HiddenWallet();
    final now = ref.watch(nowProvider);
    final found = ref.watch(ownMoneyProvider);
    final money = found.value;
    final old = now.can(MemberPower.accountOwn) ? ref.watch(oldBalanceProvider).value : null;
    // المفتوح له بطاقته فوقها
    final history = ref.watch(statementsProvider);
    final statements =
        history.value?.items.where((one) => one.id != money?.open?.id).take(_most).toList() ??
        const <OwnPayout>[];
    return AppScreen(
      title: now.job == MemberJob.owner || now.job == MemberJob.storeManager ? 'المحفظة' : 'مالي',
      actions: [
        const WalletVisibility(),
        if (now.can(MemberPower.exportsDownload)) const DownloadAction('my-money'),
      ],
      subtitle: money?.branchName,
      scrollBelow: money != null,
      below: money == null ? null : BalanceCard(money, withdrawal: withdrawalOf(money, now)),
      onRefresh: () {
        ref
          ..invalidate(statementsProvider)
          ..invalidate(oldBalanceProvider);
        return ref.refresh(ownMoneyProvider.future);
      },
      footer: [
        if (money != null && withdrawalOf(money, now) == Withdrawal.open)
          AppButton(
            'اسحب ${formatNumber(money.available)}',
            icon: LucideIcons.handCoins,
            kind: ButtonKind.gold,
            onPressed: () => context.go(withdrawPath),
          ),
      ],
      children: [
        if (old != null && needsAnswer(old)) OldBalanceCard(old),
        Loaded(
          found,
          onRetry: () => ref.invalidate(ownMoneyProvider),
          builder: (money) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              ?_whyNotNow(money, withdrawalOf(money, now)),
              if (money.open case final open?)
                OpenRequest(open, money: money, key: ValueKey(open.id)),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  AppButton(
                    'حركات الرصيد',
                    icon: LucideIcons.history,
                    kind: ButtonKind.plain,
                    isSmall: true,
                    onPressed: () => context.go('/money/places/${DuePlace.available.code}'),
                  ),
                  if (MerchantTool.report.available(now))
                    AppButton(
                      'تقرير الشحنات',
                      icon: MerchantTool.report.icon,
                      kind: ButtonKind.plain,
                      isSmall: true,
                      onPressed: () => MerchantTool.report.open(context, ref),
                    ),
                ],
              ),
              MoneyPath(money),
              _Aside(money),
              if (money.early case final early?) _Early(early),
            ],
          ),
        ),
        if (history.value?.items.isNotEmpty == true || history.hasError) ...[
          TitleWithAll('كشوفك', onAll: () => context.go('/money/statements')),
          if (statements.isNotEmpty)
            AppCard.rows([for (final one in statements) StatementRow(one)]),
          if (history.hasError && statements.isEmpty)
            AppButton(
              'أعد تحميل الكشوف',
              kind: ButtonKind.quiet,
              onPressed: () => ref.invalidate(statementsProvider),
            ),
        ],
        if (old?.statement != null && !needsAnswer(old!)) OldBalanceCard(old),
      ],
    );
  }
}

/// لماذا لا يخرج ماله الآن
Widget? _whyNotNow(OwnMoney money, Withdrawal withdrawal) {
  final OwnMoney(:destination, :payeeName, :minimum) = money;
  if (payeeName != null) {
    return Notice('يستلم مالك $payeeName مع مال تجاره، ويدفعه لك هو.');
  }
  if (destination.waiting != null) {
    return const Notice(
      'مستلم جديد ينتظر موافقتنا، فلا يخرج مال حتى نتصل بك على رقم عقدك.',
      tone: Tone.warn,
    );
  }
  if (destination.heldUntil case final until?) {
    return Notice(
      'تغيّرت جهة الاستلام أو رقم الحساب، فلا يخرج مال قبل ${formatMoment(until)}.',
      tone: Tone.warn,
    );
  }
  return switch (withdrawal) {
    Withdrawal.tooLittle => Notice('أقل ما يُسحب ${formatNumber(minimum)}.'),
    Withdrawal.noReceiver => const Notice(
      'لم يُسجل من يستلم المال بعد. اطلب من صاحب الحساب أن يسجله من «قواعد متجري».',
    ),
    Withdrawal.open || Withdrawal.closed => null,
  };
}

/// ما خرج عن الطريق: محجوز، أو موقوف، أو عليه. ولا شيء إذا لم يكن منها شيء
class _Aside extends StatelessWidget {
  const _Aside(this.money);
  final OwnMoney money;

  @override
  Widget build(BuildContext context) {
    final OwnMoney(:reserved, :held, :owes, :open) = money;
    final rows = [
      if (reserved != 0)
        _Place(DuePlace.reserved, reserved, open == null ? null : 'الكشف ${open.id}'),
      if (held != 0) _Place(DuePlace.held, held, 'عليها قضية، أو رصيد قديم لم يُؤكد بعد'),
      if (owes != 0)
        LineRow(
          title: 'عليك',
          note: 'نخصمها من أول مال يصل',
          mark: const Dot(Tone.bad),
          aside: _Amount(-owes),
        ),
    ];
    return rows.isEmpty ? const SizedBox.shrink() : AppCard.rows(rows);
  }
}

class _Place extends StatelessWidget {
  const _Place(this.place, this.amount, this.note);
  final DuePlace place;
  final int amount;
  final String? note;

  @override
  Widget build(BuildContext context) => LineRow(
    title: placeTitles[place]!,
    note: note,
    mark: const Dot(Tone.neutral),
    aside: _Amount(amount),
    onTap: () => context.go('/money/places/${place.code}'),
  );
}

class _Amount extends StatelessWidget {
  const _Amount(this.amount);
  final int amount;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .40),
    child: FittedBox(
      fit: BoxFit.scaleDown,
      child: Text(
        formatNumber(amount),
        textDirection: TextDirection.ltr,
        style: Texts.figure.copyWith(fontSize: 20, color: amount < 0 ? context.palette.bad : null),
      ),
    ),
  );
}

/// يُدفع له عند التسليم: كم بقي له من سقفه قبل أن يصل النقد
class _Early extends StatelessWidget {
  const _Early(this.early);
  final OwnMoneyEarly early;

  @override
  Widget build(BuildContext context) {
    final OwnMoneyEarly(:ceiling, :used, :isPaused) = early;
    return AppCard(
      spacing: 4,
      children: [
        const Text('ندفع لك عند التسليم', style: Texts.strong),
        AmountLine('سقفك', ceiling),
        AmountLine('استعملت منه', used),
        Text(
          isPaused
              ? 'متوقف الآن، فيُدفع لك بعد وصول النقد. اتصل بفرعك لتعرف السبب.'
              : 'ما زاد على السقف يُدفع بعد وصول نقده.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}
