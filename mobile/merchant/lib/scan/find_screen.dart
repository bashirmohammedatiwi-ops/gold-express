import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/order_screen.dart';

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
    if (context.mounted) context.pushReplacement('/orders/${found.single.number}');
    return found.single.recipientName ?? found.single.number;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'امسح شحنة',
    onBack: () => backToOrders(context),
    children: [
      LabelReader(
        mayWrite: true,
        hint: 'وجّه الكاميرا إلى ملصق الشحنة أو إلى رقم الوصل.',
        onRead: (code) => _find(context, ref, code),
      ),
    ],
  );
}
