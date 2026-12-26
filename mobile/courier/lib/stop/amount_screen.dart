import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import 'record.dart';

/// الزبون يدفع أقل: يسأل التاجر ويكمل غيرها. المبلغ لا يتغير قبل رده
class AmountScreen extends ConsumerStatefulWidget {
  const AmountScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<AmountScreen> createState() => _AmountScreenState();
}

class _AmountScreenState extends ConsumerState<AmountScreen> with Submitting {
  static const _step = 1000;
  static const _firstCut = 5000;

  /// يبقى نفسه مع كل محاولة، فلا يصل التاجر طلبان
  final _requestId = const Uuid().v4();
  final _typed = TextEditingController();
  AmountReason? _reason;

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  int get _amount => int.tryParse(digitsOf(_typed.text)) ?? 0;

  void _move(int current, int by) =>
      setState(() => _typed.text = formatNumber((_amount + by).clamp(0, current)));

  Future<void> _ask() async {
    final isSent = await submit(
      () => ref.read(apiProvider).post('/shipments/${widget.number}/amounts', {
        'requestId': _requestId,
        'amount': _amount,
        'reason': _reason!.code,
        'note': null,
      }),
    );
    if (!isSent || !mounted) return;
    await ref.read(daySyncProvider.notifier).now();
    if (mounted) context.go('/day');
  }

  @override
  Widget build(BuildContext context) =>
      OfStop(widget.number, builder: (context, day, stop) => _form(stop));

  Widget _form(WorkStop stop) {
    final current = stop.stop.codAmount;
    if (_typed.text.isEmpty) _typed.text = formatNumber(max(0, current - _firstCut));
    final isReady = _reason != null && _amount < current;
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
          onPressed: isReady ? _ask : null,
        ),
      ],
      children: [
        AppCard(
          spacing: 14,
          children: [
            AppField(
              'الزبون يدفع',
              controller: _typed,
              kind: FieldKind.amount,
              hint: 'بدل ${formatNumber(current)}',
              error: errorOf('amount'),
              onChanged: (_) => setState(() {}),
            ),
            Row(
              spacing: 10,
              children: [
                for (final (label, by) in const [('ناقص ألف', -_step), ('زائد ألف', _step)])
                  Expanded(
                    child: AppButton(
                      label,
                      kind: ButtonKind.plain,
                      onPressed: () => _move(current, by),
                    ),
                  ),
              ],
            ),
          ],
        ),
        const Text('لماذا؟', style: Texts.strong),
        for (final reason in AmountReason.values)
          if (reason != AmountReason.unknown)
            AppButton(
              reason.label,
              kind: reason == _reason ? ButtonKind.brand : ButtonKind.plain,
              onPressed: () => setState(() => _reason = reason),
            ),
        Text(
          'المبلغ لا يتغير قبل موافقة التاجر. قل للزبون إنك قد تعود.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}
