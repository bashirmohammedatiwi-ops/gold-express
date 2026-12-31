import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/session.dart';
import 'phone_store.dart';

/// أسباب الإدارة كما وصلت آخر مرة. فارغة في هاتف لم يقرأها بعد
final reasonsProvider = StreamProvider<List<CourierReason>>(
  (ref) => ref
      .watch(storeProvider)
      .watchList(ref.watch(courierProvider).id, KeptList.reasons)
      .map(
        (saved) => [
          for (final one in (saved as List<dynamic>?) ?? const [])
            CourierReason.fromJson(one as Json),
        ],
      ),
  dependencies: [courierProvider],
);

extension Hands on CourierTeam? {
  /// من يقف أمام المحاسب بنقده: هو، أو من هو تحته
  String get toWhom => switch (this?.main) {
    final main? => 'إلى ${main.courierName}',
    null => 'للمحاسب',
  };

  List<CourierTeamMember> get members => this?.members ?? const [];

  Iterable<CourierTeamMember> get out => members.where((one) => one.state == DayState.working);

  /// ما في جيوب من لم ينته يومهم. مكتوب عليه، ولم يصل يده بعد
  int get cashOut => out.fold(0, (sum, one) => sum + one.cash);
}

/// من يعمل معه، أو من هو تحته. null قبل أول قراءة
final teamProvider = StreamProvider<CourierTeam?>(
  (ref) => ref
      .watch(storeProvider)
      .watchList(ref.watch(courierProvider).id, KeptList.team)
      .map((saved) => saved == null ? null : CourierTeam.fromJson(saved as Json)),
  dependencies: [courierProvider],
);
