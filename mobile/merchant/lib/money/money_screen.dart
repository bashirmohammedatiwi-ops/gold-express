import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../home/where_now.dart';
import '../session/me.dart';
import 'coming_money.dart';
import 'how_counted.dart';
import 'money_data.dart';
import 'old_balance_card.dart';
import 'old_balance_data.dart';
import 'open_request.dart';
import 'ready_money.dart';
import 'statement_row.dart';
import 'wallet_privacy.dart';

/// المال: ما يطلبه الآن، ثم ما يأتيه بعده وأين هو، ثم ما استلمه. رقم واحد لكل معنى،
/// ولا يُجمع الجاهز مع طلب لم يصل، فقد يرجع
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
      title: 'المال',
      subtitle: 'بعد خصم أجرة التوصيل',
      actions: [
        const WalletVisibility(),
        if (now.can(MemberPower.exportsDownload)) const DownloadAction('my-money'),
      ],
      onRefresh: () {
        ref
          ..invalidate(statementsProvider)
          ..invalidate(oldBalanceProvider);
        return ref.refresh(ownMoneyProvider.future);
      },
      children: [
        if (old != null && needsAnswer(old)) OldBalanceCard(old),
        ?staleNotice(found, onRetry: () => ref.invalidate(ownMoneyProvider)),
        Loaded(
          found,
          onRetry: () => ref.invalidate(ownMoneyProvider),
          builder: (money) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              if (money.open case final open?)
                OpenRequest(open, money: money, key: ValueKey(open.id)),
              if (money.open == null || money.available > 0) ReadyMoney(money),
              const SectionTitle('يأتيك بعده'),
              ComingMoney(money),
              if (money.early case final early?) _Early(early),
            ],
          ),
        ),
        AppButton(
          'كيف نحسب الصافي لك؟',
          icon: LucideIcons.circleHelp,
          kind: ButtonKind.quiet,
          onPressed: () => showHowCounted(context),
        ),
        if (history.value?.items.isNotEmpty == true || history.hasError) ...[
          TitleWithAll('ما استلمته سابقاً', onAll: () => context.go('/money/statements')),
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
