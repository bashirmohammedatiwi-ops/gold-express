import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';

/// بضاعته المحفوظة. يقرؤها الطلب الجديد أيضاً، فلا تُسأل مرة ثانية لكل طلب
final ownGoodsProvider = FutureProvider<List<OwnGood>>((ref) async {
  ref.watch(workplaceProvider);
  final goods = await ref.read(apiProvider).getList('/merchant-app/goods');
  return goods.map(OwnGood.fromJson).toList();
});

final ownStoresProvider = FutureProvider.autoDispose<List<OwnStore>>((ref) async {
  ref.watch(workplaceProvider);
  final stores = await ref.read(apiProvider).getList('/merchant-app/stores');
  return stores.map(OwnStore.fromJson).toList();
});

/// null: رسائل الهاتف مطفأة عندنا، فلا شيء يوقفه
final phoneMessagesProvider = FutureProvider.autoDispose<bool?>((ref) async {
  ref.watch(workplaceProvider);
  final json = await ref.read(apiProvider).get('/merchant-app/phone-messages');
  return json['isStopped'] as bool?;
});

/// ثمن ما اختاره. null إذا كان فيه ما لا ثمن له: مجموع ناقص أسوأ من لا مجموع
int? goodsSum(List<OwnShipmentGood> lines, List<OwnGood> known) {
  var sum = 0;
  for (final line in lines) {
    final price = known.where((one) => one.id == line.goodId).firstOrNull?.price;
    if (price == null) return null;
    sum += price * line.count;
  }
  return sum;
}
