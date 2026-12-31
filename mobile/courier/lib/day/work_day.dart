import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../help/my_report.dart';
import '../session/session.dart';
import '../store/heard_approvals.dart';
import '../store/kept_reports.dart';
import '../store/phone_store.dart';

/// شحنة من قائمته، ومعها ما سجله عليها ولم يصل السيرفر بعد
class WorkStop {
  const WorkStop(this.stop, this.recorded, [this.heard]);
  final CourierStop stop;
  final RecordedResult? recorded;

  /// وافق التاجر وهو بلا إنترنت، فمبلغها وما يرجع منها هنا
  final HeardApproval? heard;

  int get amount => heard?.amount ?? stop.codAmount;
  String? get back => heard == null ? stop.back : heard?.back;

  bool isSameOrder(WorkStop other) =>
      stop.parcel != null && stop.parcel?.order == other.stop.parcel?.order;

  String get number => stop.number;
  String get name => stop.recipientName ?? 'زبون بلا اسم';

  /// ما يجمع الشحنات في القائمة
  String get area => stop.areaName ?? stop.governorate.label;

  /// غيّرها التاجر أو الزبون، فيجيب قبل أن يسجل شيئاً
  bool get isChanged => recorded == null && stop.changes.isNotEmpty;

  /// بقي القليل من مهلة جوابه. الساعة ساعة السيرفر، فساعة الهاتف قد تكون خطأ
  bool isAnswerNear(DateTime now) =>
      isChanged &&
      stop.changes.any(
        (change) => switch (change.dueAt) {
          final due? =>
            DateTime.parse(due).difference(now) <= const Duration(minutes: courierReminderMinutes),
          null => false,
        },
      );

  /// طلب من التاجر مبلغاً آخر ويكمل غيرها حتى يرد
  bool get isAsked =>
      recorded == null && heard == null && stop.askedAmount?.status == AmountStatus.waiting;

  /// وافق التاجر على ما طلبه الزبون، فهو ينتظر عودته
  bool get isPromised => heard != null || stop.askedAmount?.status == AmountStatus.approved;

  /// زارها ولم يُحسم مبلغها
  bool get isPriceOpen =>
      isPromised ||
      const [
        AmountStatus.waiting,
        AmountStatus.refused,
        AmountStatus.expired,
      ].contains(stop.askedAmount?.status);

  StopState get state => recorded == null ? stop.state : StopState.visited;

  /// ما لم تصله، أو سُجل أنها لم تُسلَّم ثم عاد إلى زبونها في اليوم نفسه
  bool get mayDeliver =>
      state == StopState.toVisit ||
      (state == StopState.visited && recorded?.outcome != ResultOutcome.supervisor);

  /// ماذا سُجل عليها، لمن يراها بين ما زاره
  String? get resultText {
    final recorded = this.recorded;
    if (recorded?.outcome == ResultOutcome.supervisor) return 'عند المشرف';
    final day = recorded == null ? stop.postponedTo : recorded.postponedTo;
    if (day != null) return 'الموعد: ${formatDay(day)}';
    return recorded == null
        ? stop.reasonText ?? stop.failureReason?.label
        : recorded.reasonText ?? recorded.reason?.label;
  }
}

/// يومه كما هو الآن: ما أرسله السيرفر، وفوقه ما سجله في الهاتف بعده
class WorkDay {
  WorkDay(
    this.server,
    this.results, {
    this.refusedPhotos = const [],
    this.reports = const [],
    this.heard = const [],
  }) : _latest = _latestOf(results);

  final CourierDay server;
  final List<RecordedResult> results;

  /// صور لم يقبلها السيرفر، ولا يعرف بها بعد
  final List<KeptPhoto> refusedPhotos;

  /// موافقات سمعها بالهاتف
  final List<HeardApproval> heard;

  /// بلاغاته، الأحدث أولاً
  final List<MyReport> reports;
  final Map<String, RecordedResult> _latest;

  /// المرفوضة ترجع شحنتها إلى القائمة ليسجلها من جديد
  static Map<String, RecordedResult> _latestOf(List<RecordedResult> results) => {
    for (final one in results)
      if (one.outcome != ResultOutcome.again) one.number: one,
  };

  Iterable<RecordedResult> get _counted =>
      _latest.values.where((one) => one.outcome != ResultOutcome.supervisor);
  Iterable<RecordedResult> get _delivered =>
      _counted.where((one) => one.result == CourierResult.deliver);

  late final List<WorkStop> stops = [
    for (final stop in server.stops)
      if (_latest[stop.number] case final recorded
          when recorded?.result != CourierResult.deliver ||
              recorded?.outcome == ResultOutcome.supervisor)
        WorkStop(stop, recorded, heard.where((one) => one.number == stop.number).firstOrNull),
  ];

  List<WorkStop> inState(StopState state) => stops.where((stop) => stop.state == state).toList();

  late final List<WorkStop> toVisit = inState(StopState.toVisit);

  /// تغيّرت ولم يرها بعد، ومهلته تنتهي
  late final List<WorkStop> toAnswer = [
    for (final stop in stops)
      if (stop.isAnswerNear(DateTime.parse(server.at))) stop,
  ];

  /// عند إنهاء اليوم. ما سُجل في الهاتف ينتظر وصوله، فالسيرفر هو من يعرف أين يذهب
  late final List<WorkStop> unanswered = _needing(ClosingNeed.result);
  late final List<WorkStop> toShow = _needing(ClosingNeed.scan);
  late final List<WorkStop> toReturn = _needing(ClosingNeed.returnValue);
  late final List<WorkStop> shown = stops.where((stop) => stop.stop.isShown).toList();
  List<WorkStop> _needing(ClosingNeed need) =>
      stops.where((stop) => stop.recorded == null && stop.stop.needs == need).toList();

  int get delivered => server.delivered + _delivered.length;

  /// ومنه ما رُفض وتقرر راجعه في الزيارة نفسها
  int get notDelivered =>
      inState(StopState.visited).length +
      inState(StopState.returning).where((one) => one.stop.failureReason != null).length;
  int get cash => _counted.fold(
    server.cash,
    (sum, one) =>
        sum + (one.result == CourierResult.deliver ? one.collected ?? 0 : one.feePaid ?? 0),
  );

  /// لم تصل السيرفر بعد
  int get unsent => results.where((one) => one.outcome == null).length;

  /// ما أمام الكاميرا: ملصقنا أولاً، وإلا ملصقها القديم أو وصل تاجرها، وقد يكون على أكثر من واحدة
  List<WorkStop> scanned(String code) => switch (stopOf(code)) {
    final stop? => [stop],
    null => [
      for (final one in stops)
        if (one.stop.otherNumbers.contains(code)) one,
    ],
  };

  WorkStop? stopOf(String number) => stops.where((stop) => stop.number == number).firstOrNull;

  /// ما بقي من طلبه نفسه ولم يصله، والزبون واحد
  List<WorkStop> restOfOrder(WorkStop stop) => [
    for (final one in toVisit)
      if (one.number != stop.number && one.isSameOrder(stop)) one,
  ];

  /// أجرة الطلب واحدة. من سُلّم له طرد منه أخذها السيرفر معه، ولو لم يصل الجواب بعد
  int? feeIfRefused(WorkStop stop) {
    final isTaken = server.stops.any(
      (one) =>
          one.parcel != null &&
          one.parcel?.order == stop.stop.parcel?.order &&
          _latest[one.number]?.result == CourierResult.deliver,
    );
    return isTaken ? null : stop.stop.feeIfRefused;
  }

  /// بقية الطلب عند الباب نفسه، ثم الحي نفسه، وإذا انتهى فأول حي بعده.
  /// done: ما سُجل الآن ولم يصل القائمة بعد
  WorkStop? nextAfter(WorkStop? last, {Iterable<WorkStop> done = const []}) {
    final gone = {last?.number, for (final one in done) one.number};
    final ready = toVisit.where(
      (stop) => !stop.isChanged && !stop.isAsked && !gone.contains(stop.number),
    );
    if (last == null) return ready.firstOrNull;
    return ready.where((stop) => stop.isSameOrder(last)).firstOrNull ??
        ready.where((stop) => stop.area == last.area).firstOrNull ??
        ready.firstOrNull;
  }
}

final _savedDayProvider = StreamProvider<CourierDay?>(
  (ref) => ref.watch(storeProvider).watchDay(ref.watch(courierProvider).id),
  dependencies: [courierProvider],
);
final _resultsProvider = StreamProvider<List<RecordedResult>>(
  (ref) => ref.watch(storeProvider).watchResults(ref.watch(courierProvider).id),
  dependencies: [courierProvider],
);

final _refusedPhotosProvider = StreamProvider<List<KeptPhoto>>(
  (ref) => ref.watch(storeProvider).watchRefusedPhotos(ref.watch(courierProvider).id),
  dependencies: [courierProvider],
);

final _heardProvider = StreamProvider<List<HeardApproval>>(
  (ref) => ref.watch(storeProvider).watchApprovals(ref.watch(courierProvider).id),
  dependencies: [courierProvider],
);

final _reportsProvider = StreamProvider<List<KeptReport>>(
  (ref) => ref.watch(storeProvider).watchReports(ref.watch(courierProvider).id),
  dependencies: [courierProvider],
);

/// null قبل أن تصل أول قائمة
final workDayProvider = Provider<WorkDay?>(
  (ref) {
    final day = ref.watch(_savedDayProvider).value;
    final results = ref.watch(_resultsProvider).value;
    final refusedPhotos = ref.watch(_refusedPhotosProvider).value ?? const [];
    final kept = ref.watch(_reportsProvider).value ?? const [];
    final heard = ref.watch(_heardProvider).value ?? const [];
    return day == null || results == null
        ? null
        : WorkDay(
            day,
            results,
            refusedPhotos: refusedPhotos,
            reports: reportsOf(day, kept),
            heard: heard,
          );
  },
  dependencies: [
    _savedDayProvider,
    _resultsProvider,
    _refusedPhotosProvider,
    _reportsProvider,
    _heardProvider,
  ],
);
