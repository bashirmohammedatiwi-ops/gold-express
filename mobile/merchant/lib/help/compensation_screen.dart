import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../money/money_data.dart';
import '../session/me.dart';
import 'compensation_row.dart';
import 'help_data.dart';
import 'open_sent.dart';
import 'writing.dart';

/// تعويض واحد: كم، ولماذا، وكيف حُسب، وجوابه عنه
class CompensationScreen extends ConsumerStatefulWidget {
  const CompensationScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<CompensationScreen> createState() => _CompensationScreenState();
}

class _CompensationScreenState extends ConsumerState<CompensationScreen> with Submitting {
  Future<bool> _answer(OwnCompensationAnswer answer, String done, {String? note}) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/compensations/${widget.id}/answer', {
        'answer': answer.code,
        'note': note,
      }),
    );
    if (!mounted) return false;
    refreshCompensations(ref);
    // القبول والاسترجاع يغيّران ما له عندنا
    refreshMoney(ref);
    if (isDone) showToast(context, done);
    return isDone;
  }

  Future<void> _object() async {
    final why = await showSheet<String>(
      context,
      title: 'لماذا تعترض؟',
      child: Builder(
        builder: (context) => Writing(
          label: 'اكتب السبب، والمبلغ الذي تراه صحيحاً',
          action: 'أرسل الاعتراض',
          onSend: (text) async {
            Navigator.pop(context, text);
            return false;
          },
        ),
      ),
    );
    if (why == null || !mounted) return;
    await _answer(
      OwnCompensationAnswer.object,
      'وصل اعتراضك. ينظر فيه شخص لم يشارك في القرار',
      note: why,
    );
  }

  AppButton _button(OwnCompensationAnswer answer, int? amount) => switch (answer) {
    OwnCompensationAnswer.accept => AppButton(
      amount == null ? 'أقبل' : 'أقبل ${formatNumber(amount)}',
      kind: ButtonKind.gold,
      isBusy: isBusy,
      onPressed: () => _answer(answer, 'قبلت، ودخل المبلغ حسابك'),
    ),
    OwnCompensationAnswer.takeBack => AppButton(
      'أسترجع الشحنة وأعيد المبلغ',
      kind: ButtonKind.plain,
      isBusy: isBusy,
      onPressed: () => _answer(answer, 'نرجع لك الشحنة، ونخصم المبلغ من حسابك'),
    ),
    OwnCompensationAnswer.keep => AppButton(
      'أحتفظ بالمبلغ',
      kind: ButtonKind.plain,
      isBusy: isBusy,
      onPressed: () => _answer(answer, 'بقي المبلغ لك'),
    ),
    OwnCompensationAnswer.object || OwnCompensationAnswer.unknown => AppButton(
      'أعترض',
      kind: ButtonKind.plain,
      isBusy: isBusy,
      onPressed: _object,
    ),
  };

  @override
  Widget build(BuildContext context) {
    final provider = compensationProvider(widget.id);
    final found = ref.watch(provider);
    final it = found.value;
    final amount = it?.amount;
    return AppScreen(
      title: it?.reason.label ?? 'التعويض',
      subtitle: it?.recipientName ?? it?.number,
      below: amount == null ? null : _Amount(amount),
      onBack: () => backToHelp(context),
      actions: [
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-compensation', filters: {'id': widget.id}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      footer: [
        for (final answer in it?.answers ?? const <OwnCompensationAnswer>[])
          if (answer != OwnCompensationAnswer.unknown) _button(answer, amount),
      ],
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (it) => _Decision(it, failureNotice),
        ),
      ],
    );
  }
}

class _Amount extends StatelessWidget {
  const _Amount(this.amount);
  final int amount;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('تعويضك', style: Texts.body.copyWith(color: Palette.onHeroMuted)),
        FittedBox(
          child: Text(
            formatNumber(amount),
            style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
          ),
        ),
      ],
    ),
  );
}

class _Decision extends ConsumerWidget {
  const _Decision(this.it, this.failure);
  final OwnCompensation it;
  final Widget? failure;

  /// دفعنا القيمة كاملة، فالبضاعة لنا إذا قبل
  bool get _isWhole =>
      it.state == OwnCompensationState.answer &&
      (it.reason == CompensationReason.lost || it.reason == CompensationReason.lostReturn);

  String? get _deadline => switch (it) {
    OwnCompensation(state: OwnCompensationState.found, :final answerBy?) =>
      'إذا لم ترد حتى ${formatMoment(answerBy)} يبقى المبلغ لك، وتصير البضاعة للشركة.',
    OwnCompensation(:final answerBy?, :final objectBy?) =>
      'إذا لم ترد حتى ${formatMoment(answerBy)} يدخل المبلغ حسابك، '
          'ويبقى حق الاعتراض حتى ${formatMoment(objectBy)}.',
    OwnCompensation(:final answerBy?) =>
      'إذا لم ترد حتى ${formatMoment(answerBy)} يدخل المبلغ حسابك.',
    OwnCompensation(:final objectBy?) => 'لك أن تعترض حتى ${formatMoment(objectBy)}.',
    _ => null,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final palette = context.palette;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard(
          children: [
            Row(children: [Pill(it.state.label, tone: it.state.pill)]),
            if (it.why case final why?) Text(why, style: Texts.strong),
            if (_isWhole) const Text('بعد القبول تصير البضاعة ملك الشركة.'),
          ],
        ),
        if (it.waitsForName case final name?) Notice('ينتظر رد $name.'),
        ?failure,
        if (_deadline case final deadline?)
          Text(deadline, style: Texts.small.copyWith(color: palette.muted)),
        Disclosure(
          'كيف حسبناه؟',
          children: [
            AppCard.rows([
              LineRow(
                title: it.basis.label,
                aside: switch (it.amount) {
                  final amount? => Text(formatNumber(amount), style: Texts.strong),
                  null => const SizedBox.shrink(),
                },
              ),
              if (it.paidAmount case final paid?)
                LineRow(
                  title: 'دخل حسابك',
                  aside: Text(formatNumber(paid), style: Texts.strong),
                ),
              LineRow(
                label: 'رقم الشحنة',
                title: it.number,
                onTap: ref.watch(nowProvider).can(MemberPower.shipmentsRead)
                    ? () => context.push('/orders/${it.number}')
                    : null,
              ),
            ]),
          ],
        ),
      ],
    );
  }
}
