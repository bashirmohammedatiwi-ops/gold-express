import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'area_field.dart';
import 'shipment_data.dart';
import 'shipment_form.dart';

typedef ErrorOf = String? Function(String field);

/// ما بقي ناقصاً، فوق زر لا يعمل حتى يكتمل
class Missing extends StatelessWidget {
  const Missing(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Texts.small.copyWith(color: context.palette.goldText, fontWeight: FontWeight.w600),
  );
}

/// من هو وأين. onChanged يعيد رسم الشاشة ليظهر ما بقي ناقصاً
class CustomerFields extends StatelessWidget {
  const CustomerFields(this.form, {super.key, required this.errorOf, required this.onChanged});
  final ShipmentForm form;
  final ErrorOf errorOf;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 14,
    children: [
      AppField(
        'اسم الزبون',
        controller: form.name,
        error: errorOf('recipientName'),
        onChanged: (_) => onChanged(),
      ),
      AreaField(
        area: form.area,
        error: errorOf('areaId'),
        onChosen: (area) {
          form.area = area;
          onChanged();
        },
      ),
      AppField(
        'أقرب نقطة دالة',
        controller: form.address,
        error: errorOf('address'),
        hint: 'شارع أو جامع أو مدرسة، ولون الباب',
        onChanged: (_) => onChanged(),
      ),
      AppField(
        'رقم بديل، اختياري',
        controller: form.phone2,
        kind: FieldKind.phone,
        error: errorOf('recipientPhone2'),
        onChanged: (_) => onChanged(),
      ),
    ],
  );
}

/// كم يدفع الزبون، وكم يصل التاجر، وما يُكتب أحياناً
class AmountFields extends StatelessWidget {
  const AmountFields(this.form, {super.key, required this.errorOf, required this.onChanged});
  final ShipmentForm form;
  final ErrorOf errorOf;
  final VoidCallback onChanged;

  void _set(TextEditingController field, int amount) {
    field.text = formatNumber(amount);
    onChanged();
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      AppField(
        'المبلغ من الزبون',
        controller: form.amount,
        kind: FieldKind.amount,
        error: errorOf('codAmount'),
        hint: 'مع أجرة التوصيل. اكتب 0 إذا كانت مدفوعة',
        onChanged: (_) => onChanged(),
      ),
      if (form.likelyAmount case final amount?)
        AppButton(
          'تقصد ${formatNumber(amount)}؟',
          kind: ButtonKind.plain,
          onPressed: () => _set(form.amount, amount),
        ),
      if (form.needsValue)
        AppField(
          form.codAmount == 0
              ? 'قيمة البضاعة، لأن الشحنة بلا مبلغ'
              : 'قيمة البضاعة، لأن المبلغ فوق ${formatNumber(valueNeededAbove)}',
          controller: form.value,
          kind: FieldKind.amount,
          error: errorOf('declaredValue'),
          hint: 'نعوضك بها إذا ضاعت أو تلفت',
          onChanged: (_) => onChanged(),
        ),
      if (form.area case final area?) _Net(form, area),
      Disclosure(
        'تفاصيل أكثر',
        children: [DetailFields(form, errorOf: errorOf, onChanged: onChanged)],
      ),
    ],
  );
}

/// ما يُكتب أحياناً عن الشحنة
class DetailFields extends StatelessWidget {
  const DetailFields(this.form, {super.key, required this.errorOf, required this.onChanged});
  final ShipmentForm form;
  final ErrorOf errorOf;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      AppField('المحتوى', controller: form.description, error: errorOf('description')),
      AppField(
        'عدد القطع',
        controller: form.pieces,
        kind: FieldKind.count,
        error: errorOf('pieces'),
        onChanged: (_) => onChanged(),
      ),
      const Text('حجم الطرد', style: Texts.strong),
      ChoiceChips<ParcelSize?>(
        chosen: form.parcelSize,
        wraps: true,
        options: [
          (null, 'غير محدد'),
          for (final size in ParcelSize.values)
            if (size != ParcelSize.unknown) (size, size.label),
        ],
        onChoose: (size) {
          form.parcelSize = size;
          onChanged();
        },
      ),
      if (errorOf('parcelSize') case final error?) Missing(error),
      AppCard.rows([
        YesNoRow(
          'قابل للكسر',
          isOn: form.fragile,
          onChange: (isOn) {
            form.fragile = isOn;
            onChanged();
          },
        ),
        YesNoRow(
          'يفتحها الزبون قبل الدفع',
          isOn: form.allowOpen,
          onChange: (isOn) {
            form.allowOpen = isOn;
            onChanged();
          },
        ),
      ]),
      if (errorOf('fragile') case final error?) Missing(error),
      // إذا صارت لازمة سُئل عنها مع المبلغ
      if (!form.needsValue)
        AppField(
          'قيمة البضاعة، اختيارية',
          controller: form.value,
          kind: FieldKind.amount,
          error: errorOf('declaredValue'),
          hint: 'نعوضك بها إذا ضاعت أو تلفت',
          onChanged: (_) => onChanged(),
        ),
      AppField('ملاحظة للمندوب', controller: form.notes, error: errorOf('notes')),
      AppField('رقم الوصل عندك', controller: form.reference, error: errorOf('reference')),
    ],
  );
}

String belowFeeText(int fee, int amount) =>
    'أقل من أجرة التوصيل ${formatNumber(fee)}. يُسجل عليك ${formatNumber(fee - amount)}';

/// الأجرة وما يصل التاجر، لمن يراهما. غيره لا يُسأل السيرفر عنهما أصلاً
class _Net extends ConsumerWidget {
  const _Net(this.form, this.area);
  final ShipmentForm form;
  final OwnArea area;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (!ref.watch(nowProvider).can(MemberPower.feeRead)) return const SizedBox.shrink();
    final palette = context.palette;
    final quote = ref.watch(quoteProvider((storeId: form.storeId, areaId: area.id)));
    final amount = form.codAmount ?? 0;
    return switch (quote) {
      AsyncData(value: final fee) when amount > 0 && amount < fee => Notice(
        belowFeeText(fee, amount),
        tone: Tone.warn,
      ),
      AsyncData(value: final fee) => AppCard(
        spacing: 4,
        children: [
          AmountLine('أجرة التوصيل إلى ${area.governorate.label}', fee),
          if (amount == 0)
            const Text('تُحسب عليك، لأن الشحنة مدفوعة')
          else
            AmountLine('يصلك بعد التسليم', amount - fee, isMain: true),
        ],
      ),
      AsyncError(:final error) => Notice(
        error is ApiFailure ? error.message : 'تعذر حساب الأجرة',
        tone: Tone.bad,
      ),
      _ => Text('نحسب الأجرة…', style: TextStyle(color: palette.muted)),
    };
  }
}
