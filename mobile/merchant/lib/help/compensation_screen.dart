import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../money/money_data.dart';
import '../session/me.dart';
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
  Future<void> _answer(OwnCompensationAnswer answer, {String? note}) async {
    await submit(
      () => ref.read(apiProvider).post('/merchant-app/compensations/${widget.id}/answer', {
        'answer': answer.code,
        'note': note,
      }),
    );
    if (!mounted) return;
    refreshCompensations(ref);
    // القبول والاسترجاع يغيّران ما له عندنا
    refreshMoney(ref);
  }

  Future<void> _object() async {
    final why = await showSheet<String>(
      context,
      title: 'لماذا تعترض؟',
      child: Builder(
        builder: (context) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 14,
          children: [
            const Notice('ينظر فيه شخص لم يشارك في القرار.'),
            Writing(
              label: 'السبب، والمبلغ الذي تراه صحيحاً',
              action: 'أرسل الاعتراض',
              onSend: (text) async {
                Navigator.pop(context, text);
                return false;
              },
            ),
          ],
        ),
      ),
    );
    if (why == null || !mounted) return;
    await _answer(OwnCompensationAnswer.object, note: why);
  }

  AppButton _button(OwnCompensationAnswer answer, int? amount) => switch (answer) {
    OwnCompensationAnswer.accept => AppButton(
      amount == null ? 'أقبل' : 'أقبل ${formatNumber(amount)}',
      kind: ButtonKind.gold,
      isBusy: isBusy,
      onPressed: () => _answer(answer),
    ),
    OwnCompensationAnswer.takeBack => AppButton(
      'أسترجع الطلب وأعيد المبلغ',
      kind: ButtonKind.plain,
      isBusy: isBusy,
      onPressed: () => _answer(answer),
    ),
    OwnCompensationAnswer.keep => AppButton(
      'أحتفظ بالمبلغ',
      kind: ButtonKind.plain,
      isBusy: isBusy,
      onPressed: () => _answer(answer),
    ),
    OwnCompensationAnswer.object || OwnCompensationAnswer.unknown => AppButton(
      'أعترض',
      kind: ButtonKind.plain,
      isBusy: isBusy,
      onPressed: _object,
    ),
  };

  List<Widget> _answers(OwnCompensation it) {
    final buttons = [
      for (final answer in it.answers)
        if (answer != OwnCompensationAnswer.unknown) _button(answer, it.amount),
    ];
    // كلمتان قصيرتان تتجاوران، فيبقى الموعد ظاهراً على هاتف قصير
    return it.answers.contains(OwnCompensationAnswer.accept)
        ? [
            Row(spacing: 10, children: [for (final button in buttons) Expanded(child: button)]),
          ]
        : buttons;
  }

  @override
  Widget build(BuildContext context) {
    final provider = compensationProvider(widget.id);
    final found = ref.watch(provider);
    final it = found.value;
    return AppScreen(
      title: switch (it) {
        final it? => inOrderWords(it.reason.label),
        null => 'التعويض',
      },
      subtitle: it?.recipientName ?? it?.number,
      isBlue: true,
      onBack: () => backToHelp(context),
      actions: [
        if (ref.watch(nowProvider).can(MemberPower.exportsDownload))
          DownloadAction('my-compensation', filters: {'id': widget.id}),
      ],
      onRefresh: () => ref.refresh(provider.future),
      footer: it == null ? const [] : _answers(it),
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
      'إذا قبلت دخل المبلغ حسابك الآن، وبلا رد يدخل ${formatMoment(answerBy)}. '
          'ولك أن تعترض في الحالين حتى ${formatMoment(objectBy)}.',
    OwnCompensation(:final answerBy?) =>
      'إذا لم ترد حتى ${formatMoment(answerBy)} يدخل المبلغ حسابك.',
    OwnCompensation(:final objectBy?) => 'لك أن تعترض حتى ${formatMoment(objectBy)}.',
    _ => null,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final muted = Texts.body.copyWith(color: context.palette.muted);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        ?failure,
        Ticket(
          stub: Column(
            children: [
              if (it.amount case final amount?) FactRow(it.basis.label, formatNumber(amount)),
              if (it.paidAmount case final paid? when paid > 0)
                FactRow('دخل حسابك', formatNumber(paid)),
              FactRow(
                'الطلب',
                it.number,
                onTap: ref.watch(nowProvider).can(MemberPower.shipmentsRead)
                    ? () => context.push('/orders/${it.number}')
                    : null,
              ),
            ],
          ),
          children: [
            if (it.amount case final amount?) ...[
              Text('تعويضك', style: muted),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: AlignmentDirectional.centerStart,
                child: Text(formatNumber(amount), style: Texts.figure.copyWith(fontSize: 50)),
              ),
            ],
            if (it.why case final why?) Text(inOrderWords(why), style: Texts.strong),
            Text(it.state.label, style: muted),
          ],
        ),
        if (it.waitsForName case final name?) Notice('ينتظر رد $name.'),
        if (_isWhole || _deadline != null)
          Text(
            [if (_isWhole) 'بعد القبول تصير البضاعة ملك الشركة.', ?_deadline].join(' '),
            style: Texts.body.copyWith(color: Palette.onHeroMuted),
          ),
      ],
    );
  }
}
