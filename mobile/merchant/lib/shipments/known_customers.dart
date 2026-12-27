import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';

/// آخر زبائنه، ليمتلئ عنوانهم إذا انقطع الإنترنت. في ذاكرة التطبيق وحدها ولا تُكتب في الهاتف:
/// تزول مع الخروج، ومع تغيير مكان العمل، ومع إغلاق التطبيق
class KnownCustomers extends AsyncNotifier<List<RecentCustomer>> {
  DateTime? _readAt;

  @override
  Future<List<RecentCustomer>> build() async {
    if (ref.watch(workplaceProvider) == null) return const [];
    return await _read() ?? const [];
  }

  /// مع كل فتح لشاشة الشحنة الجديدة. انقطاع الإنترنت لا يمسح ما عنده
  Future<void> refresh() async {
    await future;
    final fresh = await _read();
    if (!ref.mounted) return;
    if (fresh != null) state = AsyncData(fresh);
  }

  /// null إذا انقطع الإنترنت. القسم المطفأ، ومن تغيّر عمله، لا يبقى عنده أحد
  Future<List<RecentCustomer>?> _read() async {
    try {
      final found = await ref.read(apiProvider).getList('/merchant-app/customers');
      _readAt = DateTime.now();
      return found.map(RecentCustomer.fromJson).toList();
    } on ApiFailure catch (failure) {
      return failure.status == 0 ? null : const [];
    }
  }

  bool get _isOld => switch (_readAt) {
    final at? => DateTime.now().difference(at) > const Duration(days: recentCustomersDays),
    null => true,
  };

  RecentCustomer? of(String phone) =>
      _isOld ? null : (state.value ?? const []).where((one) => one.phone == phone).firstOrNull;
}

/// زبون هذه الشحنة في سجله، ولو كان قديماً ولم يعد بين آخر زبائنه
final isKnownProvider = FutureProvider.autoDispose.family<bool, String>((ref, number) async {
  final found = await ref.watch(apiProvider).getList('/merchant-app/customers', {'number': number});
  return found.isNotEmpty;
});

final knownCustomersProvider = AsyncNotifierProvider<KnownCustomers, List<RecentCustomer>>(
  KnownCustomers.new,
);
