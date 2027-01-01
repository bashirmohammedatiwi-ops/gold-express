import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'shipment_form.dart';

typedef ErrorOf = String? Function(String field);

/// يعلّم مكان الخانة في الشاشة، فننزل إليها إذا كان الخطأ فيها
typedef Spot = Widget Function(String field, Widget child);

/// ما بقي ناقصاً، فوق زر الحفظ
class Missing extends StatelessWidget {
  const Missing(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Texts.small.copyWith(color: context.palette.goldText, fontWeight: FontWeight.w600),
  );
}

/// خطأ في اختيار، تحته كما هو تحت خانات الكتابة
class Fault extends StatelessWidget {
  const Fault(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Text(
    text,
    style: Texts.small.copyWith(color: context.palette.bad, fontWeight: FontWeight.w700),
  );
}

String missingText(int count) => switch (count) {
  1 => 'بقيت خانة واحدة',
  2 => 'بقيت خانتان',
  _ when count <= 10 => 'بقيت $count خانات',
  _ => 'بقيت $count خانة',
};

String belowFeeText(int fee, int amount) =>
    'أقل من أجرة التوصيل ${formatNumber(fee)}. يُسجل عليك ${formatNumber(fee - amount)}';

/// عليها يُحسب التعويض. لازمة لما لا مبلغ عليه، ولما زاد مبلغه
class ValueField extends StatelessWidget {
  const ValueField(this.form, {super.key, required this.errorOf, required this.onChanged});
  final ShipmentForm form;
  final ErrorOf errorOf;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) => AppField(
    form.needsValue ? 'قيمة البضاعة' : 'قيمة البضاعة، اختيارية',
    controller: form.value,
    kind: FieldKind.amount,
    error: errorOf('declaredValue'),
    hint: 'نعوضك بها إذا ضاعت أو تلفت',
    onChanged: (_) => onChanged(),
  );
}

/// ما يُكتب أحياناً عن الطلب
class DetailFields extends StatelessWidget {
  const DetailFields(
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
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      // ما اختاره من بضاعته يُكتب على الملصق، فلا وصف ثانٍ
      if (form.goods.isEmpty)
        spot(
          'description',
          AppField(
            'البضاعة',
            controller: form.description,
            error: errorOf('description'),
            hint: 'مثل: قميص أزرق',
          ),
        ),
      spot(
        'pieces',
        AppField(
          'عدد القطع',
          controller: form.pieces,
          kind: FieldKind.count,
          error: errorOf('pieces'),
          onChanged: (_) => onChanged(),
        ),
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
      if (errorOf('parcelSize') case final error?) Fault(error),
      YesNoRow(
        'قابل للكسر',
        isOn: form.fragile,
        onChange: (isOn) {
          form.fragile = isOn;
          onChanged();
        },
      ),
      if (errorOf('fragile') case final error?) Fault(error),
      YesNoRow(
        'الزبون يفتح الطلب قبل أن يدفع',
        isOn: form.allowOpen,
        onChange: (isOn) {
          form.allowOpen = isOn;
          onChanged();
        },
      ),
      if (errorOf('allowOpen') case final error?) Fault(error),
      // إذا صارت لازمة سُئل عنها مع المبلغ
      if (!form.needsValue)
        spot('declaredValue', ValueField(form, errorOf: errorOf, onChanged: onChanged)),
      spot('notes', AppField('ملاحظة للمندوب', controller: form.notes, error: errorOf('notes'))),
      spot(
        'recipientPhone2',
        AppField(
          'هاتف ثانٍ للزبون',
          controller: form.phone2,
          kind: FieldKind.phone,
          error: errorOf('recipientPhone2'),
          onChanged: (_) => onChanged(),
        ),
      ),
      spot(
        'reference',
        AppField('رقم الوصل عندك', controller: form.reference, error: errorOf('reference')),
      ),
    ],
  );
}

/// «45» في خانة مبلغ: يسأله هل يقصد 45,000، ويكتبها بضغطة
class LikelyAmount extends StatelessWidget {
  const LikelyAmount(this.amount, {super.key, required this.field, required this.onChanged});
  final int amount;
  final TextEditingController field;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) => AppButton(
    'تقصد ${formatNumber(amount)}؟',
    kind: ButtonKind.plain,
    onPressed: () {
      field.text = formatNumber(amount);
      onChanged();
    },
  );
}
