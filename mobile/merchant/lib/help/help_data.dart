import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import '../shipments/shipment_data.dart';
import '../store/phone_store.dart';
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

typedef _About = ({OwnProblem problem, String? number, int? payoutId});

/// ما كتب عنه ولم نعرف هل وصل، ورقم إرساله. يبقى إذا أُغلقت الشاشة أو بدأت من جديد لأن الطلب تحرك،
/// فلا تُفتح شكوى ثانية لأن جواب الأولى ضاع. والشكوى يبقى رقمها يوماً في الهاتف ولو أُغلق التطبيق،
/// أما غيرها فالسيرفر يعرف أنه مفتوح من قبل
class _Unanswered {
  _Unanswered(this._store, this._memberId);
  final PhoneStore _store;
  final int? _memberId;
  final _ids = <_About, String>{};

  Future<String> idOf(_About about) async {
    if (about.problem != OwnProblem.person) {
      return _ids.putIfAbsent(about, () => const Uuid().v4());
    }
    final kept = await _kept();
    final id = _ids.putIfAbsent(about, () => kept[about.number ?? ''] ?? const Uuid().v4());
    await _keep({...kept, about.number ?? '': id});
    return id;
  }

  Future<void> answered(_About about) async {
    _ids.remove(about);
    if (about.problem != OwnProblem.person) return;
    await _keep((await _kept())..remove(about.number ?? ''));
  }

  Future<Map<String, String>> _kept() async {
    final kept = await _store.read(
      KeptList.complaints,
      (json) => (json! as Json).cast<String, String>(),
    );
    final isRecent = kept != null && DateTime.now().difference(kept.readAt).inDays < 1;
    return isRecent ? {...kept.content} : {};
  }

  Future<void> _keep(Map<String, String> ids) => _store.keep(KeptList.complaints, _memberId, ids);
}

final _unanswered = Provider<_Unanswered>(
  (ref) => _Unanswered(ref.read(phoneStoreProvider), ref.watch(workplaceProvider)),
);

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
    final unanswered = ref.read(_unanswered);
    final api = ref.read(apiProvider);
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
      final requestId = await unanswered.idOf(about);
      sent = OwnProblemSent.fromJson(
        await api.post(path.toString(), {
          'requestId': requestId,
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
    if (sent != null || failure?.code == 'request_reused') await unanswered.answered(about);
    if (mounted && sent != null) refreshTickets(ref);
    return sent;
  }
}
