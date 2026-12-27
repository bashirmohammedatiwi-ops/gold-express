import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../scan/parcel_photo.dart';
import 'forget_customer.dart';
import 'order_screen.dart';
import 'shipment_data.dart';

/// ما جرى للشحنة من أولها، ورقمها، وصور طردها
class MovesScreen extends ConsumerWidget {
  const MovesScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = shipmentProvider(number);
    final found = ref.watch(provider);
    return AppScreen(
      title: 'حركات الشحنة',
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
            children: [
              AppCard.rows([
                for (final (index, step) in shipment.steps.reversed.indexed)
                  LineRow(
                    title: step.title,
                    note: step.by,
                    mark: Diamond(
                      side: 11,
                      color: index == 0 ? Palette.gold : context.palette.link,
                    ),
                    aside: Text(formatMoment(step.at), style: Texts.small),
                  ),
              ]),
              ParcelPhotos(shipment),
              ForgetCustomer(shipment),
            ],
          ),
        ),
      ],
    );
  }
}
