import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';
import 'known_customers.dart';
import 'shipment_data.dart';
import 'shipment_form.dart';

/// ما نعرفه عن صاحب الرقم. null إذا كان القسم مطفأً أو انقطع الاتصال، والكتابة باليد لا تنتظره.
/// كل رقم وجوابه، فجواب متأخر لرقم سابق لا يظهر
final customerLookupProvider = FutureProvider.autoDispose.family<CustomerLookup?, String>((
  ref,
  phone,
) async {
  ref.watch(workplaceProvider);
  try {
    final found = await ref.read(apiProvider).post('/merchant-app/customer-lookups', {
      'phone': phone,
    });
    return CustomerLookup.fromJson(found);
  } on ApiFailure catch (failure) {
    if (failure.status != 0) return null;
    final kept = ref.read(knownCustomersProvider.notifier).of(phone);
    return kept == null ? null : await _fromKept(ref, kept);
  }
});

/// بلا إنترنت: زبونه من ذاكرة التطبيق، وبلا درجة لأنها قد تغيرت
Future<CustomerLookup> _fromKept(Ref ref, RecentCustomer kept) async {
  final areas = await ref.read(areasProvider.future);
  return CustomerLookup(
    id: null,
    outcome: LookupOutcome.own,
    score: null,
    suggestion: CustomerLookupSuggestion(
      governorate: kept.governorate,
      areaName: areas.where((one) => one.id == kept.areaId).firstOrNull?.name,
      wasDelivered: kept.wasDelivered,
    ),
  );
}

/// ينتظر قراره في صاحب الرقم: اقتراح لم يُجب عنه، أو أكثر من واحد، أو الجواب نفسه لم يصل
bool isCustomerAsked(WidgetRef ref, ShipmentForm form) {
  final answer = ref.watch(customerLookupProvider(form.phone.text));
  return answer.isLoading ||
      switch (form.known) {
        null => answer.value?.suggestion != null,
        final many => many.length > 1,
      };
}
