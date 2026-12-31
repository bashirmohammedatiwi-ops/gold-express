import 'package:dahab_kit/dahab_kit.dart';

import '../store/kept_lists.dart';

/// نقده لمن: للمحاسب، أو لمندوبه الرئيسي الذي يقف به هو أمام المحاسب.
/// من صار تحت غيره في وسط يومه يسلّم لكل منهما قسماً
class CashSplit {
  CashSplit(CourierDay day, CourierTeam? team, {int unsent = 0})
    : _main = team?.main,
      withOthers = team.cashOut,
      commission = day.commission,
      forMain = (day.cashForMain ?? 0) + (team?.main == null ? 0 : unsent),
      _forCashier = day.cash - (day.cashForMain ?? 0) + (team?.main == null ? unsent : 0);

  final CourierTeamMain? _main;

  /// ما في جيوب من تحته. مكتوب عليه، ولم يصل يده بعد
  final int withOthers;
  final int commission;
  final int forMain;
  final int _forCashier;

  int get inPocket => forMain + _forCashier - withOthers;

  bool get isAllForMain => _forCashier == 0 && (forMain > 0 || _main != null);
  String get toMain => switch (_main) {
    final main? => 'إلى ${main.courierName}',
    // فُصل عنه بعد أن قبض له
    null => 'إلى مندوبك الرئيسي',
  };

  /// أول ما يسلّمه، وبعد أن يأخذ عمولته
  String get toWhom => isAllForMain ? toMain : 'للمحاسب';
  int get amount => isAllForMain ? forMain : _forCashier - commission;

  /// ما بقي بعده لمندوبه الرئيسي
  int get rest => isAllForMain ? 0 : forMain;
}
