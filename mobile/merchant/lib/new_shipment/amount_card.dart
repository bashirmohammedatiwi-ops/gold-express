import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/pay_lines.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';

/// كم يدفع الزبون، وتحته مباشرة ما يبقى للتاجر وهو يكتب، فلا يفاجئه الكشف
class AmountCard extends ConsumerWidget {
  const AmountCard(
    this.form, {
    super.key,
    required this.errorOf,
    required this.spot,
    required this.onChanged,
  });
  final ShipmentForm form;
  final ErrorOf errorOf;
  final Spot spot;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // غيره لا يُسأل السيرفر عن الأجرة أصلاً
    final seesFee = ref.watch(nowProvider).can(MemberPower.feeRead);
    final area = form.area;
    return AppCard(
      spacing: 14,
      children: [
        const Text('المبلغ', style: Texts.title),
        if (!form.isPrepaid) ...[
          spot(
            'codAmount',
            AppField(
              'كم يدفع الزبون؟',
              controller: form.amount,
              kind: FieldKind.amount,
              isMain: true,
              error: errorOf('codAmount'),
              hint: seesFee ? null : 'مع أجرة التوصيل',
              onChanged: (_) => onChanged(),
            ),
          ),
          if (form.likelyAmount case final amount?)
            LikelyAmount(amount, field: form.amount, onChanged: onChanged),
          if (seesFee)
            ChoiceChips<bool>(
              wraps: true,
              options: const [(false, 'مع أجرة التوصيل'), (true, 'من دون الأجرة')],
              chosen: form.addsFee,
              onChoose: (adds) {
                form.addsFee = adds;
                onChanged();
              },
            ),
        ],
        YesNoRow(
          'الزبون دفع لي مسبقاً',
          isOn: form.isPrepaid,
          onChange: (isOn) {
            form.isPrepaid = isOn;
            onChanged();
          },
        ),
        if (form.needsValue)
          spot('declaredValue', ValueField(form, errorOf: errorOf, onChanged: onChanged)),
        if (seesFee)
          if (area == null)
            const _Hint('اختر المنطقة لترى أجرة التوصيل والصافي لك.')
          else
            _Net(form, area),
      ],
    );
  }
}

class _Hint extends StatelessWidget {
  const _Hint(this.text);
  final String text;

  @override
  Widget build(BuildContext context) =>
      Text(text, style: Texts.body.copyWith(color: context.palette.muted));
}

class _Net extends ConsumerWidget {
  const _Net(this.form, this.area);
  final ShipmentForm form;
  final OwnArea area;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = quoteProvider((storeId: form.storeId, areaId: area.id));
    return switch (ref.watch(provider)) {
      AsyncData(value: (:final fee, since: null)) => _lines(fee),
      AsyncData(value: (:final fee, :final since?)) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 6,
        children: [
          _lines(fee),
          _Hint('الأجرة كما عرفناها $since. نحسبها من جديد حين يصلنا الطلب.'),
        ],
      ),
      AsyncError(:final error) => Notice(
        error is ApiFailure ? error.message : 'تعذّر حساب الأجرة.',
        tone: Tone.warn,
        action: AppButton(
          'حاول مرة ثانية',
          kind: ButtonKind.plain,
          isSmall: true,
          onPressed: () => ref.invalidate(provider),
        ),
      ),
      _ => const _Hint('نحسب الأجرة…'),
    };
  }

  Widget _lines(int fee) {
    final pays = form.codAmount;
    if (pays == null || form.likelyAmount != null) {
      return _Hint(
        'أجرة التوصيل إلى ${area.governorate.label} ${formatNumber(fee)}. اكتب المبلغ لترى الصافي لك.',
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        PayLines(pays: pays, fee: fee),
        if (pays > 0 && pays < fee) Notice(belowFeeText(fee, pays), tone: Tone.warn),
      ],
    );
  }
}
