import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';

/// لمن في عمله شيء من المساعدة: بلاغ، أو مطالبة، أو سؤال عن مال
extension Helped on MemberNow {
  bool get usesHelp =>
      can(MemberPower.ticketsOpen) || can(MemberPower.claimsOpen) || can(MemberPower.moneyUse);
  bool get seesCompensations => can(MemberPower.claimsOpen) || can(MemberPower.moneyUse);
  bool mayReport(OwnProblem problem) => problem.powers.any(can);
}

final helpProvider = FutureProvider.autoDispose<OwnHelp>((ref) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnHelp.fromJson(await ref.read(apiProvider).get('/merchant-app/help'));
});

class TicketPages extends PagedNotifier<OwnTicketRow> {
  @override
  Future<Paged<OwnTicketRow>> build() {
    ref.watch(workplaceProvider);
    return super.build();
  }

  @override
  Future<Paged<OwnTicketRow>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/tickets', {'cursor': cursor}),
    OwnTicketRow.fromJson,
  );
}

final ticketsProvider = AsyncNotifierProvider.autoDispose<TicketPages, Paged<OwnTicketRow>>(
  TicketPages.new,
);

final ticketProvider = FutureProvider.autoDispose.family<OwnTicket, int>((ref, id) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnTicket.fromJson(await ref.read(apiProvider).get('/merchant-app/tickets/$id'));
});

class CompensationPages extends PagedNotifier<OwnCompensation> {
  @override
  Future<Paged<OwnCompensation>> build() {
    ref.watch(workplaceProvider);
    return super.build();
  }

  @override
  Future<Paged<OwnCompensation>> read(int? cursor) async => Paged.fromJson(
    await ref.read(apiProvider).get('/merchant-app/compensations', {'cursor': cursor}),
    OwnCompensation.fromJson,
  );
}

final compensationsProvider =
    AsyncNotifierProvider.autoDispose<CompensationPages, Paged<OwnCompensation>>(
      CompensationPages.new,
    );

final compensationProvider = FutureProvider.autoDispose.family<OwnCompensation, int>((
  ref,
  id,
) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnCompensation.fromJson(
    await ref.read(apiProvider).get('/merchant-app/compensations/$id'),
  );
});

void refreshTickets(WidgetRef ref) => ref
  ..invalidate(ticketsProvider)
  ..invalidate(ticketProvider);

void refreshCompensations(WidgetRef ref) => ref
  ..invalidate(helpProvider)
  ..invalidate(compensationsProvider)
  ..invalidate(compensationProvider);

/// يرسل البلاغ إلى الدعم
mixin Reporting<W extends ConsumerStatefulWidget> on ConsumerState<W>, Submitting<W> {
  /// نفسه عند إعادة المحاولة، فلا يُفتح طلبان
  final _requestId = const Uuid().v4();

  /// null إذا لم يصل
  Future<OwnProblemSent?> report(
    OwnProblem problem, {
    String? number,
    int? payoutId,
    bool isCourier = false,
    String text = '',
    List<int> photoIds = const [],
  }) async {
    OwnProblemSent? sent;
    await submit(() async {
      sent = OwnProblemSent.fromJson(
        await ref.read(apiProvider).post('/merchant-app/tickets', {
          'requestId': _requestId,
          'problem': problem.code,
          'number': number,
          'payoutId': payoutId,
          'isCourier': isCourier,
          'text': text.trim().isEmpty ? null : text.trim(),
          'photoIds': photoIds,
        }),
      );
    });
    if (mounted && sent != null) refreshTickets(ref);
    return sent;
  }
}
