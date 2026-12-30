import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';
import 'step_frame.dart';

/// آخر الخطوات: كم يأخذ المندوب من الزبون، وكم يصل التاجر، ثم الحفظ
class AmountStep extends StatefulWidget {
  const AmountStep(
    this.form, {
    super.key,
    required this.errorOf,
    this.labelSummary,
    required this.failure,
    required this.isBusy,
    required this.onChanged,
    required this.onCustomer,
    required this.onDetails,
    required this.onSave,
    required this.onBack,
  });
  final ShipmentForm form;
  final ErrorOf errorOf;
  final String? labelSummary;
  final Widget? failure;
  final bool isBusy;
  final VoidCallback onChanged;
  final VoidCallback onCustomer;
  final VoidCallback onDetails;
  final VoidCallback onSave;
  final VoidCallback onBack;

  @override
  State<AmountStep> createState() => _AmountStepState();
}

class _AmountStepState extends State<AmountStep> {
  /// قيمة البضاعة تُكتب باللوحة نفسها، بعد المبلغ الذي جعلها لازمة
  bool _isAtValue = false;

  static const _format = DigitsOnly(9, isGrouped: true);

  ShipmentForm get _form => widget.form;
  bool get _writesValue => _isAtValue && _form.needsValue;
  bool get _asksValue =>
      _form.needsValue && !_writesValue && _form.value.text.isEmpty && !_isAmountWrong;
  bool get _isAmountWrong => _form.codProblem != null;

  void _atValue(bool isOn) => setState(() => _isAtValue = isOn);

  void _fixAmount(int amount) {
    _form.amount.text = formatNumber(amount);
    widget.onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final field = _writesValue ? _form.value : _form.amount;
    return StepFrame(
      at: 2,
      onBack: _writesValue ? () => _atValue(false) : widget.onBack,
      footer: [
        ?widget.failure,
        Row(
          spacing: 10,
          children: [
            Expanded(child: _main()),
            AppButton(
              'تفاصيل',
              kind: ButtonKind.plain,
              isSmall: true,
              onPressed: widget.isBusy ? null : widget.onDetails,
            ),
          ],
        ),
      ],
      children: [
        if (widget.labelSummary case final summary?) Notice(summary),
        HoldToPaste(
          field,
          format: _format,
          onChanged: widget.onChanged,
          child: Ticket(
            stub: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 2,
              children: [
                StubAmount(
                  _writesValue ? 'قيمة البضاعة' : 'من الزبون',
                  field.text.isEmpty ? '0' : field.text,
                  color: field.text.isEmpty ? context.palette.controlLine : null,
                ),
                _note(),
              ],
            ),
            children: [_Customer(_form, onChange: widget.onCustomer)],
          ),
        ),
        TypingPad(field, roomy: true, format: _format, onChanged: widget.onChanged),
      ],
    );
  }

  Widget _main() => _asksValue
      ? AppButton('التالي: قيمة البضاعة', kind: ButtonKind.gold, onPressed: () => _atValue(true))
      : AppButton(
          switch (_form.codAmount) {
            final amount? when amount > 0 => 'احفظ بـ${formatNumber(amount)}، والتالية',
            0 => 'احفظ مدفوعة، والتالية',
            _ => 'احفظ، والتالية',
          },
          kind: ButtonKind.gold,
          isBusy: widget.isBusy,
          onPressed: _form.amountProblem == null ? widget.onSave : null,
        );

  /// سطر واحد تحت الرقم، فلا تتحرك اللوحة وهو يكتب
  Widget _note() {
    final refused = widget.errorOf(_writesValue ? 'declaredValue' : 'codAmount');
    if (refused != null) return _Problem(refused);
    if (_writesValue) {
      return _form.value.text.isEmpty || _form.amountProblem == null
          ? _Hint(
              _form.codAmount == 0
                  ? 'لأن الشحنة بلا مبلغ. نعوضك بها إذا ضاعت أو تلفت'
                  : 'لأن المبلغ فوق ${formatNumber(valueNeededAbove)}. نعوضك بها إذا ضاعت أو تلفت',
            )
          : _Problem(_form.amountProblem!);
    }
    if (_form.codAmount == null) return const _Hint('بالدينار مع أجرة التوصيل. اكتب 0 للمدفوعة');
    if (_form.likelyAmount case final amount?) {
      return Align(
        alignment: AlignmentDirectional.centerStart,
        child: AppButton(
          'تقصد ${formatNumber(amount)}؟',
          kind: ButtonKind.plain,
          isSmall: true,
          onPressed: () => _fixAmount(amount),
        ),
      );
    }
    final problem = _asksValue ? null : _form.amountProblem;
    return problem == null ? _Net(_form) : _Problem(problem);
  }
}

class _Hint extends StatelessWidget {
  const _Hint(this.text);
  final String text;

  @override
  Widget build(BuildContext context) =>
      Text(text, style: Texts.small.copyWith(color: context.palette.muted));
}

class _Problem extends StatelessWidget {
  const _Problem(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Semantics(liveRegion: true, child: Missing(text));
}

class _Customer extends StatelessWidget {
  const _Customer(this.form, {required this.onChange});
  final ShipmentForm form;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) => Row(
    spacing: 8,
    children: [
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(form.name.text, maxLines: 1, overflow: TextOverflow.ellipsis, style: Texts.title),
            Row(
              spacing: 4,
              children: [
                Icon(LucideIcons.mapPin, color: context.palette.muted, size: 15),
                Expanded(
                  child: Text(
                    placeText(form.area!.governorate, form.area!.name),
                    style: Texts.small.copyWith(color: context.palette.muted),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
      AppButton('غيّر', kind: ButtonKind.quiet, isSmall: true, onPressed: onChange),
    ],
  );
}

/// ما يصل التاجر، لمن يراه. غيره لا يُسأل السيرفر عنه أصلاً
class _Net extends ConsumerWidget {
  const _Net(this.form);
  final ShipmentForm form;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(nowProvider).can(MemberPower.feeRead)) {
      return const _Hint('المبلغ يشمل أجرة التوصيل');
    }
    final quote = ref.watch(quoteProvider((storeId: form.storeId, areaId: form.area!.id)));
    final amount = form.codAmount ?? 0;
    return switch (quote) {
      AsyncData(value: final fee) when amount == 0 => _Hint(
        'أجرة التوصيل ${formatNumber(fee)} تُحسب عليك',
      ),
      AsyncData(value: final fee) when amount < fee => _Problem(belowFeeText(fee, amount)),
      AsyncData(value: final fee) => Wrap(
        alignment: WrapAlignment.spaceBetween,
        spacing: 6,
        runSpacing: 6,
        children: [
          _Share('أجرة التوصيل ${formatNumber(fee)}', isNet: false),
          _Share('يصلك ${formatNumber(amount - fee)}', isNet: true),
        ],
      ),
      AsyncError(:final error) => _Problem(
        error is ApiFailure ? error.message : 'تعذر حساب الأجرة',
      ),
      _ => const _Hint('نحسب الأجرة…'),
    };
  }
}

/// سطر الأجرة والصافي بارتفاع التلميح نفسه، وتلتف القيم عند تكبير الخط.
class _Share extends StatelessWidget {
  const _Share(this.text, {required this.isNet});
  final String text;
  final bool isNet;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: isNet ? palette.goodWash : palette.goldWash,
        borderRadius: Shape.pill,
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 7),
        child: Text(
          text,
          style: Texts.small.copyWith(
            color: isNet ? palette.good : palette.goldText,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }
}
