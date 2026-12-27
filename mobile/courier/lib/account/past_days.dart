import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/session.dart';

/// أيامه شهراً بعد شهر، الأحدث أولاً
class PastDays extends PagedNotifier<OwnPastDay> {
  /// أقدم شهر قرأه، فيبدأ منه كشفه. null قبل أن يفتح شهراً سابقاً
  int? oldestMonth;

  @override
  Future<Paged<OwnPastDay>> build() {
    ref.watch(courierProvider);
    oldestMonth = null;
    return super.build();
  }

  @override
  Future<Paged<OwnPastDay>> read(int? cursor) async {
    final days = Paged.fromJson(
      await ref.read(apiProvider).get('/courier-app/days', {'cursor': ?cursor}),
      OwnPastDay.fromJson,
    );
    oldestMonth = cursor;
    return days;
  }
}

final pastDaysProvider = AsyncNotifierProvider.autoDispose<PastDays, Paged<OwnPastDay>>(
  PastDays.new,
  dependencies: [courierProvider],
);
