import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';

final ownMoneyProvider = FutureProvider.autoDispose<OwnMoney>((ref) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnMoney.fromJson(await ref.read(apiProvider).get('/merchant-app/money'));
});

class StatementPages extends PagedNotifier<OwnPayout> {
  @override
  Future<Paged<OwnPayout>> build() {
    ref.watch(workplaceProvider);
    return super.build();
  }

  @override
  Future<Paged<OwnPayout>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/payouts', {'cursor': cursor}),
    OwnPayout.fromJson,
  );
}

final statementsProvider = AsyncNotifierProvider.autoDispose<StatementPages, Paged<OwnPayout>>(
  StatementPages.new,
);

final statementProvider = FutureProvider.autoDispose.family<OwnPayout, int>((ref, id) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnPayout.fromJson(await ref.read(apiProvider).get('/merchant-app/payouts/$id'));
});

/// أسطر كشف واحد، أو ما في خانة واحدة من الرصيد، أو ما نُقل من النظام القديم
typedef DueFilter = ({int? payoutId, DuePlace? place, DueKind? kind});

class DuePages extends PagedNotifier<OwnDue> {
  DuePages(this.filter);
  final DueFilter filter;

  @override
  Future<Paged<OwnDue>> build() {
    ref.watch(workplaceProvider);
    return super.build();
  }

  @override
  Future<Paged<OwnDue>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/dues', {
      'payoutId': filter.payoutId,
      'place': filter.place?.code,
      'kind': filter.kind?.code,
      'cursor': cursor,
    }),
    OwnDue.fromJson,
  );
}

final duesProvider = AsyncNotifierProvider.autoDispose.family<DuePages, Paged<OwnDue>, DueFilter>(
  DuePages.new,
);

/// الطلب وإلغاؤه ينقلان المال بين خاناته، فيتغير كل ما يعرضه
void refreshMoney(WidgetRef ref) => ref
  ..invalidate(ownMoneyProvider)
  ..invalidate(statementsProvider)
  ..invalidate(statementProvider)
  ..invalidate(duesProvider);
