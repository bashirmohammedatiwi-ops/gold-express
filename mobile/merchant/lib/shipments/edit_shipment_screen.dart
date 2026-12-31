import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../new_shipment/amount_card.dart';
import '../new_shipment/customer_card.dart';
import '../new_shipment/details_card.dart';
import 'form_fields.dart';
import 'form_spots.dart';
import 'order_screen.dart';
import 'shipment_data.dart';
import 'shipment_form.dart';

/// تعديل شحنة لم نستلمها بعد: كل بياناتها في صفحة واحدة
class EditShipmentScreen extends ConsumerWidget {
  const EditShipmentScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final shipment = ref.watch(shipmentProvider(number));
    final areas = ref.watch(areasProvider);
    if ((shipment.value, areas.value) case (final shipment?, final areas?)) {
      return _Edit(shipment: shipment, areas: areas);
    }
    return AppScreen(
      title: 'تعديل الشحنة',
      onBack: () => backToOrders(context),
      children: [
        Loaded(
          shipment.hasError ? shipment : areas,
          onRetry: () => ref
            ..invalidate(shipmentProvider(number))
            ..invalidate(areasProvider),
          builder: (_) => const Center(child: CircularProgressIndicator()),
        ),
      ],
    );
  }
}

class _Edit extends ConsumerStatefulWidget {
  const _Edit({required this.shipment, required this.areas});
  final OwnShipment shipment;
  final List<OwnArea> areas;

  @override
  ConsumerState<_Edit> createState() => _EditState();
}

class _EditState extends ConsumerState<_Edit> with Submitting, FormSpots {
  late final _form = ShipmentForm.of(widget.shipment, widget.areas);

  @override
  void dispose() {
    _form.dispose();
    super.dispose();
  }

  bool _tried = false;

  String? _errorOf(String field) => errorOf(field) ?? (_tried ? _form.problems[field] : null);

  Future<void> _save() async {
    if (_form.problems.keys.firstOrNull case final missing?) {
      setState(() => _tried = true);
      return showSpot(missing);
    }
    final isSaved = await submit(
      () => ref
          .read(apiProvider)
          .put('/merchant-app/shipments/${widget.shipment.number}', _form.toJson()),
    );
    if (!mounted) return;
    if (!isSaved) {
      if (failure?.fields.keys.firstOrNull case final field?) showSpot(field);
      return;
    }
    refreshReadyShipments(ref);
    showToast(context, 'حُفظ التعديل');
    backToOrders(context);
  }

  Future<void> _askCancel() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'تلغي هذه الشحنة؟',
      child: Column(
        spacing: 10,
        children: [
          AppButton(
            'نعم، ألغها',
            kind: ButtonKind.danger,
            onPressed: () => Navigator.pop(context, true),
          ),
          AppButton('لا', kind: ButtonKind.plain, onPressed: () => Navigator.pop(context)),
        ],
      ),
    );
    if (isSure ?? false) await _cancel();
  }

  Future<void> _cancel() async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/shipments/${widget.shipment.number}/cancel'),
    );
    if (!mounted) return;
    refreshReadyShipments(ref);
    if (!isDone) return;
    showToast(context, 'أُلغيت');
    backToOrders(context);
  }

  void _redraw() => setState(() {});

  @override
  Widget build(BuildContext context) {
    _form.fee = watchFee(ref, storeId: _form.storeId, area: _form.area);
    return AppScreen(
      title: 'تعديل الطلب',
      subtitle: 'لم يأخذه المندوب بعد، فتعدّل ما تريد',
      onBack: () => backToOrders(context),
      footer: [
        ?failureNotice,
        if (_tried && _form.problems.isNotEmpty) Missing(missingText(_form.problems.length)),
        AppButton(
          'احفظ التعديل',
          icon: LucideIcons.check,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: _save,
        ),
      ],
      children: [
        CustomerCard(_form, errorOf: _errorOf, spot: spot, looksUp: false, onChanged: _redraw),
        AmountCard(_form, errorOf: _errorOf, spot: spot, onChanged: _redraw),
        DetailsCard(_form, errorOf: _errorOf, spot: spot, onChanged: _redraw),
        AppButton(
          'ألغِ الشحنة',
          icon: LucideIcons.x,
          kind: ButtonKind.danger,
          onPressed: isBusy ? null : _askCancel,
        ),
      ],
    );
  }
}
