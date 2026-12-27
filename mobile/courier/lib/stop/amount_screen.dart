import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import '../store/heard_approvals.dart';
import 'asks_merchant.dart';
import 'record.dart';

/// الزبون يدفع أقل: يسأل التاجر ويكمل غيرها. المبلغ لا يتغير قبل رده
class AmountScreen extends ConsumerStatefulWidget {
  const AmountScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<AmountScreen> createState() => _AmountScreenState();
}

class _AmountScreenState extends ConsumerState<AmountScreen> with Submitting, AsksMerchant {
  static const _firstCut = 5000;
  static const _mostDigits = 9;
  static final _reasons = [
    for (final reason in AmountReason.values)
      if (reason != AmountReason.unknown) (reason, reason.label),
  ];

  /// null قبل أن يكتب شيئاً، فأول رقم يبدأ مبلغاً جديداً ولا يُضاف إلى المقترح
  int? _typed;
  AmountReason? _reason;

  void _add(String digits) {
    final next = int.parse('${_typed ?? 0}$digits');
    if ('$next'.length <= _mostDigits) setState(() => _typed = next);
  }

  @override
  Widget build(BuildContext context) =>
      OfStop(widget.number, builder: (context, day, stop) => _form(stop));

  Widget _form(WorkStop stop) {
    final current = stop.amount;
    final amount = _typed ?? max(0, current - _firstCut);
    final isReady = _reason != null && amount < current;
    return AppScreen(
      title: 'الزبون يدفع',
      subtitle: stop.name,
      isBlue: true,
      onBack: () => backToStop(context, ref, stop.number),
      footer: [
        ?problem,
        AppButton(
          'أرسل للتاجر وأكمل غيرها',
          kind: ButtonKind.gold,
          icon: LucideIcons.send,
          isBusy: isBusy,
          onPressed: isReady
              ? () => ask(stop.number, amount: amount, wish: {'reason': _reason!.code})
              : null,
        ),
        Text(
          'المبلغ لا يتغير قبل موافقة التاجر.',
          textAlign: TextAlign.center,
          style: Texts.small.copyWith(color: Palette.onHeroMuted),
        ),
      ],
      children: [
        _Pays(amount, current: current, error: errorOf('amount')),
        // الرمز لهذا المبلغ وحده، فلا لوحة تغيّره وهو يسأل عنه
        if (byPhone(stop, Wish(kind: AmountKind.amount, amount: amount)) case final card?) ...[
          AppButton(
            'غيّر المبلغ',
            kind: ButtonKind.plain,
            icon: LucideIcons.pencil,
            onPressed: () => setState(() => failure = null),
          ),
          card,
        ] else ...[
          HeaderChoice(
            options: _reasons,
            chosen: _reason,
            onChoose: (reason) => setState(() => _reason = reason),
            wraps: true,
          ),
          NumberPad(
            onDigits: _add,
            onErase: () => setState(() => _typed = (_typed ?? amount) ~/ 10),
          ),
        ],
      ],
    );
  }
}

class _Pays extends StatelessWidget {
  const _Pays(this.amount, {required this.current, required this.error});
  final int amount;
  final int current;
  final String? error;

  @override
  Widget build(BuildContext context) {
    final problem = error ?? (amount < current ? null : 'اكتب أقل من ${formatNumber(current)}');
    return Column(
      children: [
        Semantics(
          liveRegion: true,
          label: 'الزبون يدفع ${formatNumber(amount)}',
          excludeSemantics: true,
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              formatNumber(amount),
              style: Texts.figure.copyWith(fontSize: 56, height: 1.2, color: Palette.onHero),
            ),
          ),
        ),
        Text(
          problem ?? 'بدل ${formatNumber(current)}',
          textAlign: TextAlign.center,
          style: Texts.body.copyWith(
            color: problem == null ? Palette.onHeroMuted : Palette.onHero,
            fontWeight: problem == null ? null : FontWeight.w700,
          ),
        ),
      ],
    );
  }
}
