import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

final teamProvider = FutureProvider.autoDispose<Team>((ref) async {
  ref.refreshWhileShown();
  return Team.fromJson(await ref.read(apiProvider).get('/merchant-app/team'));
});

/// سجل الفريق صفحة بعد صفحة. المفتاح موظف واحد، أو null للكل
class TeamLogPages extends AsyncNotifier<TeamLogPage> {
  TeamLogPages(this.memberId);
  final int? memberId;

  @override
  Future<TeamLogPage> build() => _read(null);

  Future<TeamLogPage> _read(int? cursor) async => TeamLogPage.fromJson(
    await ref.read(apiProvider).get('/merchant-app/team-log', {
      'cursor': cursor,
      'memberId': memberId,
    }),
  );

  Future<void> more() async {
    final shown = await future;
    final next = await _read(shown.nextCursor);
    state = AsyncData(
      TeamLogPage(items: [...shown.items, ...next.items], nextCursor: next.nextCursor),
    );
  }
}

final teamLogProvider = AsyncNotifierProvider.autoDispose.family<TeamLogPages, TeamLogPage, int?>(
  TeamLogPages.new,
);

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
