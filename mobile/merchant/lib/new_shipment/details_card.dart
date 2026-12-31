import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/form_fields.dart';
import '../shipments/shipment_form.dart';
import 'order_presets.dart';

/// ما يُكتب أحياناً، مطوي حتى يُطلب. يُفتح وحده إذا كان الخطأ فيه
class DetailsCard extends StatefulWidget {
  const DetailsCard(
    this.form, {
    super.key,
    required this.errorOf,
    required this.spot,
    required this.onChanged,
    this.isNew = false,
    this.previous,
    this.onLabel,
  });
  final ShipmentForm form;
  final ErrorOf errorOf;
  final Spot spot;
  final VoidCallback onChanged;

  /// النماذج وقناة البيع والملصق المطبوع من قبل لطلب جديد وحده
  final bool isNew;
  final OwnShipment? previous;
  final VoidCallback? onLabel;

  static const fields = [
    'recipientPhone2',
    'description',
    'pieces',
    'parcelSize',
    'fragile',
    'allowOpen',
    'notes',
    'reference',
    'channelId',
  ];

  @override
  State<DetailsCard> createState() => _DetailsCardState();
}

class _DetailsCardState extends State<DetailsCard> {
  bool _isOpen = false;
  ShipmentForm get _form => widget.form;

  bool get _hasError =>
      DetailsCard.fields.any((field) => widget.errorOf(field) != null) ||
      (!_form.needsValue && widget.errorOf('declaredValue') != null);

  @override
  Widget build(BuildContext context) {
    final isOpen = _isOpen || _hasError;
    final form = _form;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows([
          LineRow(
            title: 'تفاصيل إضافية',
            note: 'البضاعة، عدد القطع، ملاحظة للمندوب',
            aside: Icon(isOpen ? LucideIcons.minus : LucideIcons.plus, size: 20),
            onTap: () => setState(() => _isOpen = !isOpen),
          ),
        ]),
        if (isOpen)
          AppCard(
            spacing: 14,
            children: [
              if (widget.isNew) ...[
                if (widget.onLabel case final onLabel?)
                  AppButton(
                    'عندي ملصق مطبوع من قبل',
                    icon: LucideIcons.scanBarcode,
                    kind: ButtonKind.plain,
                    onPressed: onLabel,
                  ),
                widget.spot(
                  'channelId',
                  OrderPresets(
                    form,
                    key: ValueKey(form.storeId),
                    onChanged: widget.onChanged,
                    error: widget.errorOf('channelId'),
                  ),
                ),
                if (widget.previous case final last? when _canRepeat(last)) _repeat(last),
              ],
              DetailFields(
                form,
                errorOf: widget.errorOf,
                spot: widget.spot,
                onChanged: widget.onChanged,
              ),
            ],
          ),
      ],
    );
  }

  // لا نبدل ما اختاره الموظف أو قرأه من نموذج، ولا ننقل السعر أو بيانات الزبون.
  bool _canRepeat(OwnShipment last) =>
      _form.pieces.text == '1' &&
      !_form.fragile &&
      _form.parcelSize == null &&
      (last.pieces > 1 || last.fragile || last.parcelSize != null) &&
      last.parcelSize != ParcelSize.unknown;

  Widget _repeat(OwnShipment last) => AppCard(
    spacing: 8,
    children: [
      const Text('الطرد السابق', style: Texts.strong),
      Text(
        [
          'عدد القطع ${formatNumber(last.pieces)}',
          if (last.parcelSize case final size?) size.label,
          if (last.fragile) 'قابل للكسر',
        ].join('، '),
      ),
      AppButton(
        'استعمل هذه المواصفات',
        kind: ButtonKind.plain,
        icon: LucideIcons.package,
        onPressed: () {
          _form.pieces.text = last.pieces.toString();
          _form.fragile = last.fragile;
          _form.parcelSize = last.parcelSize;
          widget.onChanged();
        },
      ),
    ],
  );
}
