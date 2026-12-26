import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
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

  final _typed = TextEditingController();
  AmountReason? _reason;

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      OfStop(widget.number, builder: (context, day, stop) => _form(stop));

  Widget _form(WorkStop stop) {
    final current = stop.amount;
    if (_typed.text.isEmpty) _typed.text = formatNumber(max(0, current - _firstCut));
    final amount = amountIn(_typed);
    final isReady = _reason != null && amount < current;
    return AppScreen(
      title: 'يريد سعراً آخر',
      subtitle: stop.name,
      onBack: () => context.go('/day/${stop.number}'),
      footer: [
        ?failureNotice,
        AppButton(
          'أرسل للتاجر وأكمل غيرها',
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: isReady
              ? () => ask(stop.number, amount: amount, wish: {'reason': _reason!.code})
              : null,
        ),
      ],
      children: [
        PaysCard(
          _typed,
          current: current,
          error: errorOf('amount'),
          onChanged: () => setState(() {}),
        ),
        const Text('لماذا؟', style: Texts.strong),
        for (final reason in AmountReason.values)
          if (reason != AmountReason.unknown)
            AppButton(
              reason.label,
              kind: reason == _reason ? ButtonKind.brand : ButtonKind.plain,
              onPressed: () => setState(() => _reason = reason),
            ),
        ?byPhone(stop, Wish(kind: AmountKind.amount, amount: amount)),
        Text(
          'المبلغ لا يتغير قبل موافقة التاجر. قل للزبون إنك قد تعود.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}
