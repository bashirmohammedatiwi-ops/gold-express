import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// أكبر تخفيض يوافق عليه الموظف وحده، للشحنة وفي اليوم. ما فوقه يصل صاحب الحساب
class DiscountLimits extends StatefulWidget {
  const DiscountLimits({
    super.key,
    required this.member,
    required this.isBusy,
    required this.onSave,
  });
  final TeamMember member;
  final bool isBusy;
  final void Function(int perShipment, int perDay) onSave;

  @override
  State<DiscountLimits> createState() => _DiscountLimitsState();
}

class _DiscountLimitsState extends State<DiscountLimits> {
  late final _shipment = TextEditingController(
    text: formatNumber(widget.member.discountPerShipment),
  );
  late final _day = TextEditingController(text: formatNumber(widget.member.discountPerDay));

  @override
  void dispose() {
    _shipment.dispose();
    _day.dispose();
    super.dispose();
  }

  static int _amount(TextEditingController field) => int.tryParse(digitsOf(field.text)) ?? 0;

  bool get _isChanged =>
      _amount(_shipment) != widget.member.discountPerShipment ||
      _amount(_day) != widget.member.discountPerDay;

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 12,
    children: [
      const Text('أكبر تخفيض يوافق عليه', style: Texts.strong),
      Row(
        spacing: 12,
        children: [
          for (final (label, field) in [('للشحنة', _shipment), ('في اليوم', _day)])
            Expanded(
              child: AppField(
                label,
                controller: field,
                kind: FieldKind.amount,
                onChanged: (_) => setState(() {}),
              ),
            ),
        ],
      ),
      Text(
        'ما فوق الحد يصلك أنت. ورفعه يحتاج رمزاً على هاتفك.',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
      if (_isChanged)
        AppButton(
          'احفظ الحد',
          kind: ButtonKind.plain,
          isBusy: widget.isBusy,
          onPressed: () => widget.onSave(_amount(_shipment), _amount(_day)),
        ),
    ],
  );
}
