import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/tasks.dart';
import '../session/me.dart';
import '../shipments/order_row.dart';
import '../shipments/order_screen.dart';
import '../shipments/shipment_data.dart';
import 'paper_screen.dart';
import 'parcel_photo.dart';

/// طرد في يده ويريد أن يعرف لمن هو وأين وصل: يمسحه بدل أن يكتب رقمه
class FindScreen extends ConsumerWidget {
  const FindScreen({super.key});

  Future<String> _find(BuildContext context, WidgetRef ref, String code) async {
    final found = Paged.fromJson(
      await ref.read(apiProvider).get('/merchant-app/shipments', {'code': code}),
      OwnShipmentRow.fromJson,
    ).items;
    if (found.isEmpty) {
      throw const ApiFailure(404, 'unknown_code', 'لا توجد لك شحنة بهذا الرقم');
    }
    if (found.length > 1) {
      // رقم وصله على أكثر من شحنة، ورقمنا على واحدة
      throw ApiFailure(409, 'choose_parcel', 'هذا الرقم لأكثر من شحنة', const {}, [
        for (final one in found)
          ParcelChoice(
            code: one.number,
            number: one.number,
            recipientName: one.recipientName,
            merchantName: null,
            branchName: null,
          ),
      ]);
    }
    final shipment = found.single;
    if (!context.mounted) return '';
    // الكاميرا تنتظر حتى يُغلقها، فلا تُفتح ورقة فوق ورقة
    final opens = await showSheet<bool>(
      context,
      title: shipment.recipientName ?? shipment.number,
      child: _Found(shipment),
    );
    if (context.mounted && (opens ?? false)) {
      // يعود من ملفها إلى قائمته، لا إلى كاميرا مفتوحة
      context.pushReplacement('/orders/${shipment.number}');
    }
    return shipment.recipientName ?? shipment.number;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'امسح شحنة',
    isBlue: true,
    onBack: () => backToOrders(context),
    footer: [
      if (mayCheckPapers(ref.watch(nowProvider)))
        AppButton(
          'جرد الوصولات',
          kind: ButtonKind.plain,
          icon: LucideIcons.clipboardCheck,
          onPressed: () => context.pushReplacement(papersPath),
        ),
      if (ref.watch(nowProvider).can(MemberPower.shipmentsHandover))
        AppButton(
          'جهّز ما يأخذه المندوب',
          icon: LucideIcons.packageCheck,
          kind: ButtonKind.plain,
          onPressed: () => context.push(batchPath(null)),
        ),
    ],
    children: [
      LabelReader(
        mayWrite: true,
        hint: 'وجّه الكاميرا إلى ملصق الشحنة أو إلى رقم الوصل.',
        onRead: (code) => _find(context, ref, code),
      ),
    ],
  );
}

/// التي مسحها: أين هي، وصورتها قبل أن نستلمها بلا مرور بملفها
class _Found extends ConsumerWidget {
  const _Found(this.shipment);
  final OwnShipmentRow shipment;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final OwnShipmentRow(:number, :recipientName, :governorate, :areaName) = shipment;
    final palette = context.palette;
    final file = ref.watch(shipmentProvider(number)).value;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        Text(
          '${placeText(governorate, areaName)}، ${priceText(shipment.codAmount)}',
          style: Texts.body.copyWith(color: palette.muted),
        ),
        Text(shipment.title, style: Texts.strong.copyWith(color: shipment.tone.textColor(palette))),
        StageLine(shipment.stage, showsNames: true),
        AppButton('افتحها', kind: ButtonKind.gold, onPressed: () => Navigator.pop(context, true)),
        if (file?.mayPhoto ?? false) TakeParcelPhoto(number, name: recipientName ?? number),
        AppButton('امسح غيرها', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
      ],
    );
  }
}
