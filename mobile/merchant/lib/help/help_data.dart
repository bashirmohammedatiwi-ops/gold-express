import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import '../shipments/shipment_data.dart';
import 'ticket_attention.dart';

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

/// اقتراحات للشحنة المفتوحة فقط. لا نطلب سجلاً عاماً عند غياب دعم الخادم.
typedef ShipmentHelp = ({
  List<OwnProblem> problems,
  List<OwnTicketRow> tickets,
  Map<OwnProblem, int> existing,
});
typedef HelpScope = ({int member, String number, String changedAt, bool reportable});

final shipmentHelpProvider = FutureProvider.autoDispose.family<ShipmentHelp?, HelpScope>((
  ref,
  scope,
) async {
  if (ref.watch(workplaceProvider) != scope.member) return null;
  try {
    final data = await ref.read(apiProvider).get('/merchant-app/shipments/${scope.number}/help');
    if (data['problems'] is! List || data['tickets'] is! List) return null;
    final problems = (data['problems'] as List).whereType<String>().map(OwnProblem.of).toSet();
    final tickets = (data['tickets'] as List)
        .whereType<Json>()
        .where((row) => row['number'] == scope.number && row['payoutId'] == null)
        .take(20)
        .map(OwnTicketRow.fromJson)
        .toList();
    final open = {
      for (final row in tickets)
        if (row.status != TicketStatus.closed) row.id,
    };
    final existing = <OwnProblem, int>{};
    if (data['existing'] case final List<dynamic> links) {
      for (final link in links) {
        if (link case {'problem': final String code, 'id': final int id}) {
          final kind = OwnProblem.of(code);
          if (kind != OwnProblem.person && problems.contains(kind) && open.contains(id)) {
            existing[kind] = id;
          }
        }
      }
    }
    return (problems: problems.toList(), tickets: tickets, existing: existing);
  } on ApiFailure catch (error) {
    if (error.status == 401 || error.status == 403) rethrow;
    return null;
  }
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
  ..invalidate(attentionProvider)
  ..invalidate(shipmentHelpProvider)
  ..invalidate(ticketsProvider)
  ..invalidate(ticketProvider);

void refreshCompensations(WidgetRef ref) => ref
  ..invalidate(helpProvider)
  ..invalidate(compensationsProvider)
  ..invalidate(compensationProvider);

/// ما كتب عنه ولم نعرف هل وصل، ورقم إرساله. يبقى إذا أُغلقت الشاشة أو بدأت من جديد لأن الطلب تحرك،
/// فلا تُفتح شكوى ثانية لأن جواب الأولى ضاع. في ذاكرة التطبيق وحدها
typedef _About = ({OwnProblem problem, String? number, int? payoutId});
final _unanswered = Provider<Map<_About, String>>((ref) {
  ref.watch(workplaceProvider);
  return {};
});

/// يرسل البلاغ إلى الدعم
mixin Reporting<W extends ConsumerStatefulWidget> on ConsumerState<W>, Submitting<W> {
  /// null إذا لم يصل
  Future<OwnProblemSent?> report(
    OwnProblem problem, {
    String? number,
    OwnShipment? verify,
    int? payoutId,
    bool isCourier = false,
    String text = '',
    List<int> photoIds = const [],
  }) async {
    OwnProblemSent? sent;
    final about = (problem: problem, number: number, payoutId: payoutId);
    final ids = ref.read(_unanswered);
    await submit(() async {
      if (verify != null) {
        final member = ref.read(nowProvider).memberId;
        final latest = await ref.refresh(shipmentProvider(verify.number).future);
        if (!mounted) return;
        final user = ref.read(nowProvider);
        if (member != user.memberId ||
            member != ref.read(workplaceProvider) ||
            !user.mayReport(problem) ||
            !user.can(MemberPower.shipmentsRead) ||
            (problem == OwnProblem.other && !user.can(MemberPower.ticketsOpen)) ||
            latest.number != verify.number ||
            latest.statusChangedAt != verify.statusChangedAt ||
            latest.place != verify.place ||
            latest.mayReport != verify.mayReport ||
            (isCourier && latest.courierName != verify.courierName)) {
          showToast(context, 'تغيّرت الرسالة أو صلاحياتك. راجع ما اخترته قبل الإرسال.');
          return;
        }
      }
      final path = Uri(
        path: '/merchant-app/tickets',
        queryParameters: verify == null ? null : {'statusChangedAt': verify.statusChangedAt},
      );
      sent = OwnProblemSent.fromJson(
        await ref.read(apiProvider).post(path.toString(), {
          'requestId': ids.putIfAbsent(about, () => const Uuid().v4()),
          'problem': problem.code,
          'number': number,
          'payoutId': payoutId,
          'isCourier': isCourier,
          'text': text.trim().isEmpty ? null : text.trim(),
          'photoIds': photoIds,
        }),
      );
    });
    // وصلت، أو قال السيرفر إن التي قبلها وصلت وهذه غيرها
    if (sent != null || failure?.code == 'request_reused') ids.remove(about);
    if (mounted && sent != null) refreshTickets(ref);
    return sent;
  }
}
