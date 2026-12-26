import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'money_data.dart';
import 'old_balance_card.dart';
import 'old_balance_data.dart';
import 'open_request.dart';
import 'place_screen.dart';
import 'request_sheet.dart';
import 'statement_row.dart';

/// مالي: كم يسحب الآن في الرأس، ثم أين الباقي، ثم آخر الكشوف
class MoneyScreen extends ConsumerWidget {
  const MoneyScreen({super.key});

  /// يكفي لأول نظرة، والباقي في القائمة
  static const _most = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final found = ref.watch(ownMoneyProvider);
    final money = found.value;
    final old = now.can(MemberPower.accountOwn) ? ref.watch(oldBalanceProvider).value : null;
    // المفتوح له بطاقته فوقها
    final statements = [
      ...?ref.watch(statementsProvider).value?.items.where((one) => one.id != money?.open?.id),
    ];
    return AppScreen(
      title: 'مالي',
      actions: [if (now.can(MemberPower.exportsDownload)) const DownloadAction('my-money')],
      below: money == null ? null : _Available(money),
      onRefresh: () {
        ref
          ..invalidate(statementsProvider)
          ..invalidate(oldBalanceProvider);
        return ref.refresh(ownMoneyProvider.future);
      },
      children: [
        if (old != null && needsAnswer(old)) OldBalanceCard(old),
        Loaded(
          found,
          onRetry: () => ref.invalidate(ownMoneyProvider),
          builder: (money) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              if (money.open case final open?)
                OpenRequest(open, branchName: money.branchName, key: ValueKey(open.id)),
              if (money.destination.heldUntil case final until?)
                Notice(
                  'تغيّرت جهة الاستلام أو رقم الحساب، فلا يخرج مال قبل ${formatMoment(until)}.',
                  tone: Tone.warn,
                ),
              if (money.payeeName case final payee?)
                Notice('يستلم مالك $payee مع مال تجاره، ويدفعه لك هو.'),
              _Rest(money),
            ],
          ),
        ),
        if (statements.isNotEmpty)
          AppCard.rows([
            for (final one in statements.take(_most)) StatementRow(one),
            if (statements.length > _most)
              LineRow(title: 'كل الكشوف', onTap: () => context.go('/money/statements')),
          ]),
        if (old?.statement != null && !needsAnswer(old!)) OldBalanceCard(old),
      ],
    );
  }
}

class _Available extends ConsumerWidget {
  const _Available(this.money);
  final OwnMoney money;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final OwnMoney(:available, :minimum, :open) = money;
    // الحساب المتوقف يأخذ ما بقي له مهما قلّ
    final now = ref.watch(nowProvider);
    final isEnough = available >= minimum || !now.isMerchantActive;
    // الموظف يطلبه لمن سجله صاحب الحساب، ولا يستلمه هو
    final hasReceiver = now.job == MemberJob.owner || money.destination.receivers.isNotEmpty;
    final muted = Texts.body.copyWith(color: Palette.onHeroMuted);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        MergeSemantics(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(money.payeeName == null ? 'تقدر تسحب الآن' : 'وصل، ويخرج لشريكك', style: muted),
              FittedBox(
                child: Text(
                  formatNumber(available),
                  style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
                ),
              ),
            ],
          ),
        ),
        if (money.payeeName == null && open == null && available > 0 && !hasReceiver)
          Text(
            'لم يُسجل من يستلم المال بعد. اطلب من صاحب الحساب أن يسجله من «قواعد متجري».',
            style: muted,
          )
        else if (money.payeeName == null && open == null && available > 0)
          isEnough
              ? AppButton(
                  'اطلبها',
                  icon: LucideIcons.handCoins,
                  kind: ButtonKind.gold,
                  onPressed: () => askForMoney(context, money),
                )
              : Text('أقل ما يُطلب ${formatNumber(minimum)}', style: muted),
      ],
    );
  }
}

/// ما ليس في يده الآن، وأين هو. كل سطر يفتح شحناته
class _Rest extends StatelessWidget {
  const _Rest(this.money);
  final OwnMoney money;

  @override
  Widget build(BuildContext context) {
    final OwnMoney(:waiting, :reserved, :held, :owes, :open, :expected) = money;
    final rows = [
      if (waiting != 0) _Place(DuePlace.waiting, waiting, 'سُلّمت، ويصل نقدها إلى الفرع'),
      if (reserved != 0)
        _Place(DuePlace.reserved, reserved, open == null ? null : 'الكشف ${open.id}'),
      if (held != 0) _Place(DuePlace.held, held, 'عليها قضية، أو رصيد قديم لم يُؤكد بعد'),
      if (owes != 0) LineRow(title: 'عليك', note: 'نخصمها من أول مال يصل', aside: _Amount(-owes)),
    ];
    final palette = context.palette;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        if (rows.isNotEmpty) AppCard.rows(rows),
        if (money.early case final early?) _Early(early),
        AppCard(
          spacing: 4,
          children: [
            AmountLine('كل المستحق لك', money.due, isMain: true),
            if (expected != 0)
              Text(
                'وشحنات لم تُسلَّم بعد، لك فيها ${formatNumber(expected)} إذا سُلّمت كلها.',
                style: Texts.small.copyWith(color: palette.muted),
              ),
          ],
        ),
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

class _Place extends StatelessWidget {
  const _Place(this.place, this.amount, this.note);
  final DuePlace place;
  final int amount;
  final String? note;

  @override
  Widget build(BuildContext context) => LineRow(
    title: placeTitles[place]!,
    note: note,
    aside: _Amount(amount),
    onTap: () => context.go('/money/places/${place.code}'),
  );
}

class _Amount extends StatelessWidget {
  const _Amount(this.amount);
  final int amount;

  @override
  Widget build(BuildContext context) => Text(
    formatNumber(amount),
    textDirection: TextDirection.ltr,
    style: Texts.figure.copyWith(fontSize: 20, color: amount < 0 ? context.palette.bad : null),
  );
}
