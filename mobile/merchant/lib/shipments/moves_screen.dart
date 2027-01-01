import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../scan/parcel_photo.dart';
import 'forget_customer.dart';
import 'order_row.dart';
import 'order_screen.dart';
import 'shipment_data.dart';
import 'where.dart';

/// ما جرى للشحنة من أولها، ورقمها، وصور طردها
class MovesScreen extends ConsumerWidget {
  const MovesScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = shipmentProvider(number);
    final found = ref.watch(provider);
    return AppScreen(
      title: 'ما حدث للطلب',
      subtitle: number,
      onBack: () => backToOrders(context),
      onRefresh: () => ref.refresh(provider.future),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (shipment) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [_Timeline(shipment), ParcelPhotos(shipment), ForgetCustomer(shipment)],
          ),
        ),
      ],
    );
  }
}

/// العنوان هو الحالة الحالية. آخر حركة قد تكون تعديلاً لا يغيّر الحالة.
class _Timeline extends StatelessWidget {
  const _Timeline(this.shipment);
  final OwnShipment shipment;

  @override
  Widget build(BuildContext context) {
    final steps = shipment.steps;
    final muted = Texts.small.copyWith(color: context.palette.muted, fontWeight: FontWeight.w700);
    return AppCard(
      spacing: 0,
      children: [
        Text('الآن', style: muted),
        Text(
          shipment.placeText,
          style: Texts.title.copyWith(color: shipment.tone.textColor(context.palette)),
        ),
        // الجملة نفسها التي في صفحته، فلا يُقال مكانه بكلمتين
        Text(whereIsFile(shipment)),
        Text(formatMoment(shipment.statusChangedAt), style: muted),
        const SizedBox(height: 14),
        ColoredBox(color: context.palette.line, child: const SizedBox(height: 1)),
        const SizedBox(height: 14),
        if (steps.isEmpty)
          const Text('لم يحدث شيء بعد')
        else
          for (final (index, step) in steps.reversed.indexed)
            _Event(step, latest: index == 0, oldest: index == steps.length - 1),
      ],
    );
  }
}

/// خط متصل على يمين الحركة يتمدد مع عدد أسطرها، بما فيها سبب التعثّر.
class _Event extends StatelessWidget {
  const _Event(this.step, {required this.latest, required this.oldest});
  final OwnShipmentStep step;
  final bool latest;
  final bool oldest;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return MergeSemantics(
      child: Stack(
        children: [
          if (!latest || !oldest)
            PositionedDirectional(
              start: 9,
              width: 2,
              top: latest ? 14 : 0,
              bottom: oldest ? null : 0,
              height: oldest ? 14 : null,
              child: ColoredBox(color: palette.controlLine),
            ),
          PositionedDirectional(
            start: 0,
            top: 4,
            child: SizedBox.square(
              dimension: 20,
              child: Center(
                child: Diamond(side: latest ? 13 : 9, color: latest ? Palette.gold : palette.link),
              ),
            ),
          ),
          Padding(
            padding: EdgeInsetsDirectional.fromSTEB(34, 0, 0, oldest ? 0 : 22),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              spacing: 3,
              children: [
                if (latest) const Pill('آخر ما حدث', tone: PillTone.moving),
                Text(inOrderWords(step.title), style: Texts.strong),
                if (step.by case final by? when by.trim().isNotEmpty) Text(by, style: Texts.body),
                Text(
                  formatMoment(step.at),
                  style: Texts.small.copyWith(color: palette.muted, fontWeight: FontWeight.w700),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
