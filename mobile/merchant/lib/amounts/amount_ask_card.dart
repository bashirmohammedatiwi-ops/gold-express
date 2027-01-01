import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/shipment_data.dart';

/// مبلغ ينتظر رده. ما يتجاوز حد الموظف يرسله إلى صاحب الحساب
class AmountAskCard extends ConsumerStatefulWidget {
  const AmountAskCard(this.ask, {super.key, required this.isFirst, this.opensShipment = false});
  final OwnAmountAsk ask;

  /// زر ذهبي واحد في الشاشة، للأقدم
  final bool isFirst;
  final bool opensShipment;

  @override
  ConsumerState<AmountAskCard> createState() => _AmountAskCardState();
}

class _AmountAskCardState extends ConsumerState<AmountAskCard> with Submitting {
  /// قد يكون زميله سبقه، فيُقال له من هو وتختفي البطاقة
  Future<void> _answer(String answer, String done) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/amounts/${widget.ask.id}/answer', {
        'answer': answer,
      }),
    );
    if (!mounted) return;
    refreshShipments(ref);
    showToast(context, isDone ? done : failure?.message ?? '');
  }

  @override
  Widget build(BuildContext context) {
    final OwnAmountAsk(:number, :before, :after, :net, :back, :dueAt, :overLimit) = widget.ask;
    final palette = context.palette;
    final muted = Texts.body.copyWith(color: palette.muted);
    final title = Text(_titleOf(widget.ask), style: Texts.title);
    return AppCard(
      tone: widget.isFirst ? CardTone.plain : CardTone.waiting,
      isRaised: widget.isFirst,
      spacing: 4,
      children: [
        Row(
          spacing: 12,
          children: [
            Expanded(
              child: widget.opensShipment
                  ? InkWell(
                      onTap: () => context.push('/orders/$number'),
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(minHeight: 44),
                        child: Align(alignment: AlignmentDirectional.centerStart, child: title),
                      ),
                    )
                  : title,
            ),
            if (dueAt != null) Countdown(DateTime.parse(dueAt), onEnd: () => refreshShipments(ref)),
          ],
        ),
        Text(
          [widget.ask.recipientName ?? number, ?widget.ask.description].join('، '),
          style: Texts.strong,
        ),
        Text(inOrderWords(widget.ask.text), style: Texts.body.copyWith(color: palette.goldText)),
        if (back != null) Text('يرجع إليك $back', style: Texts.strong),
        Text.rich(
          TextSpan(
            text: formatNumber(after),
            style: Texts.figure.copyWith(fontSize: 32),
            children: [
              if (after != before) TextSpan(text: '  بدل ${formatNumber(before)}', style: muted),
            ],
          ),
        ),
        if (net != null) Text(_netText(net), style: Texts.body),
        if (overLimit != null) Text(overLimit, style: Texts.body.copyWith(color: palette.bad)),
        const SizedBox(height: 6),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton(
                overLimit == null ? 'وافق' : 'أرسلها إلى ${firstName(widget.ask.ownerName)}',
                kind: widget.isFirst ? ButtonKind.gold : ButtonKind.brand,
                isBusy: isBusy,
                onPressed: () => overLimit == null
                    ? _answer('approve', 'وافقت على ${formatNumber(after)}')
                    : _answer('to_owner', 'وصلت ${widget.ask.ownerName}'),
              ),
            ),
            Expanded(
              child: AppButton(
                'ارفض',
                kind: ButtonKind.plain,
                onPressed: isBusy
                    ? null
                    : () => _answer('refuse', 'رفضت، وبقي ${formatNumber(before)}'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

/// ما يقرره، قبل اسم الزبون
String _titleOf(OwnAmountAsk ask) => switch (ask) {
  OwnAmountAsk(back: _?) => 'يأخذ قسماً ويرجع الباقي',
  _ when ask.after > ask.before => 'المبلغ يزيد',
  _ => 'الزبون يدفع أقل',
};

String _netText(int net) => net < 0
    ? 'أجرة التوصيل أكبر منه بـ${formatNumber(-net)}، وتُحسب عليك'
    : 'الصافي لك ${formatNumber(net)}';
