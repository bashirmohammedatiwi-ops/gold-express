import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final teamProvider = FutureProvider.autoDispose<Team>((ref) async {
  ref.refreshWhileShown();
  return Team.fromJson(await ref.read(apiProvider).get('/merchant-app/team'));
});

/// سجل الفريق صفحة بعد صفحة. المفتاح موظف واحد، أو null للكل
class TeamLogPages extends PagedNotifier<TeamLog> {
  TeamLogPages(this.memberId);
  final int? memberId;

  @override
  Future<Paged<TeamLog>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/team-log', {
      'cursor': cursor,
      'memberId': memberId,
    }),
    TeamLog.fromJson,
  );
}

final teamLogProvider = AsyncNotifierProvider.autoDispose
    .family<TeamLogPages, Paged<TeamLog>, int?>(TeamLogPages.new);

/// ما يُرسل عن عمل موظف. powers غائبة تعني صلاحيات العمل كما هي
Map<String, Object?> workBody({
  required MemberJob job,
  required Iterable<int> storeIds,
  Iterable<MemberPower>? powers,
  bool onlyOwn = false,
  int? discountPerShipment,
  int? discountPerDay,
}) => {
  'job': job.code,
  'storeIds': [...storeIds],
  'onlyOwn': onlyOwn,
  'powers': ?powers?.map((power) => power.code).toList(),
  'discountPerShipment': ?discountPerShipment,
  'discountPerDay': ?discountPerDay,
};
