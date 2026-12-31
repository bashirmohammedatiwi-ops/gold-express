import 'dart:async';

import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/session.dart';
import '../help/my_report.dart';
import '../store/kept_reports.dart';
import '../store/phone_store.dart';
import 'work_day.dart';

/// null: وصلنا السيرفر في آخر مرة. وإلا لماذا لم نصله
class DaySync extends Notifier<ApiFailure?> {
  static const _beat = Duration(seconds: 10);

  /// قراءة كل دقيقة تكفي، ومن ينتظر رداً على خطر يُقرأ له مع كل دقة
  static const _calmBeats = 6;

  /// ما تكتبه الإدارة ومن يعمل معه لا يتغيران كل دقيقة
  static const _listsAge = Duration(minutes: 30);

  late String _courierId;
  Timer? _release;
  Future<void>? _running;
  Future<void>? _photos;
  bool _isWantedAgain = false;
  DateTime? _listsAt;
  bool _hasTeam = false;

  @override
  ApiFailure? build() {
    _courierId = ref.watch(courierProvider).id;
    final timer = Timer.periodic(_beat, (timer) {
      final waits = ref.read(workDayProvider)?.reports.any((one) => one.isAwaited) ?? false;
      if (waits || timer.tick % _calmBeats == 0) now();
    });
    final life = AppLifecycleListener(onResume: now);
    ref
      ..listen(workDayProvider, (_, day) => _sendWhenReleased(day))
      ..onDispose(() {
        timer.cancel();
        _release?.cancel();
        life.dispose();
      });
    unawaited(Future(now));
    return null;
  }

  /// يرسل ما سُجل ثم يقرأ القائمة، بهذا الترتيب، فلا تعود إليها شحنة سُجلت.
  /// من يطلبها أثناء عملها ينتظر قراءة بدأت بعد طلبه
  Future<void> now() {
    _isWantedAgain = true;
    return _running ??= _run().whenComplete(() => _running = null);
  }

  Future<void> _run() async {
    while (_isWantedAgain && ref.mounted) {
      _isWantedAgain = false;
      ApiFailure? failure;
      try {
        final accepted = <KeptReport>[];
        await _sendReports(accepted, urgent: true);
        await _sendResults();
        await _sendReports(accepted, urgent: false);
        final day = await _api.get('/courier-app/day');
        if (!ref.mounted) return;
        // لا يختفي البلاغ إن انقطع الاتصال بعد إرساله وقبل وصول قائمة اليوم.
        // يعاد بنفس المعرّف، والموقع الذي لحقه أثناء الإرسال يبقى للدورة التالية.
        final store = _store;
        final courierId = _courierId;
        if (accepted.isEmpty) {
          await store.keepDay(courierId, day);
        } else {
          await store.transaction(() async {
            await store.keepDay(courierId, day);
            for (final report in accepted) {
              await store.reportSent(report);
            }
          });
        }
        unawaited(_readLists());
        unawaited(_photos ??= _sendPhotos().whenComplete(() => _photos = null));
      } on ApiFailure catch (problem) {
        failure = problem;
      }
      if (ref.mounted) state = failure;
    }
  }

  /// الخطر قبل كل شيء. والمفقودة بعد النتائج، فقد تكون نتيجتها سُجلت قبلها
  Future<void> _sendReports(List<KeptReport> accepted, {required bool urgent}) async {
    final waiting = await _store.reportsToSend(_courierId);
    for (final report in waiting.where((one) => isUrgentReport(one.kind) == urgent)) {
      if (!ref.mounted) return;
      try {
        await _api.post('/courier-app/reports', report.body);
        accepted.add(report);
      } on ApiFailure catch (problem) {
        if (!const [403, 409, 422].contains(problem.status)) rethrow;
        await _store.refuseReport(report.requestId, problem.message);
      }
    }
  }

  Future<void> _sendResults() async {
    while (ref.mounted) {
      final results = await _store.toSend(_courierId, clock.now());
      if (results.isEmpty) return;
      await _store.keepAnswers(await _send(results));
    }
  }

  /// ما لم يصل منها يبقى مكانه آخر ما وصل، وتُقرأ مرة أخرى في الدورة القادمة.
  /// من تحته مندوبون يقرأ ما معهم مع كل قائمة، فنقدهم عليه
  Future<void> _readLists() async {
    final now = clock.now();
    final isFresh = _listsAt != null && now.difference(_listsAt!).abs() < _listsAge;
    if (isFresh && !_hasTeam) return;
    _listsAt = isFresh ? _listsAt : now;
    final (store, api, courierId) = (_store, _api, _courierId);
    try {
      final reasons = isFresh ? null : await api.getList('/courier-app/reasons');
      final team = await api.get('/courier-app/team');
      if (!ref.mounted) return;
      _hasTeam = (team['members'] as List).isNotEmpty;
      if (reasons != null) await store.keepList(courierId, KeptList.reasons, reasons);
      await store.keepList(courierId, KeptList.team, team);
    } on ApiFailure {
      _listsAt = null;
    }
  }

  /// وحدها إلى جانب غيرها، فصورة تأخرت لا تؤخر نتيجة ولا قائمة
  Future<void> _sendPhotos() async {
    while (ref.mounted) {
      final photo = await _store.photoToSend(_courierId);
      if (photo == null) return;
      final KeptPhoto(:id, :number, :content, :takenAt) = photo;
      try {
        await _api.upload(
          '/courier-app/photos/$id',
          content,
          mimeType: TakenPhoto(content).mimeType,
          method: 'PUT',
          query: {'number': number, 'takenAt': _instant(takenAt)},
        );
      } on ApiFailure catch (problem) {
        // رفضها نهائياً، فلا تنفع إعادتها. وغير ذلك تُعاد في الدورة القادمة
        if (!const [404, 409, 413, 415, 422].contains(problem.status)) return;
        await _store.refusePhoto(id, problem.message);
        continue;
      }
      await _store.forgetPhoto(id);
    }
  }

  /// نتيجة لا يفهمها السيرفر لا توقف ما بعدها: تُرسل كل واحدة وحدها، وترجع إليه وحدها
  Future<List<CourierResultAnswer>> _send(List<RecordedResult> results) async {
    final photos = await _store.photosOf(results);
    try {
      final answers = await _api.postList('/courier-app/results', {
        'sentAt': _instant(clock.now()),
        'results': [
          for (final one in results) {...one.body, 'photos': ?photos[one.requestId]},
        ],
      });
      return answers.map(CourierResultAnswer.fromJson).toList();
    } on ApiFailure catch (problem) {
      if (problem.status != 422) rethrow;
      if (results case [final only]) {
        return [
          CourierResultAnswer(
            requestId: only.requestId,
            outcome: ResultOutcome.again,
            message: problem.message,
          ),
        ];
      }
      return [
        for (final one in results) ...await _send([one]),
      ];
    }
  }

  void _sendWhenReleased(WorkDay? day) {
    _release?.cancel();
    final now = clock.now();
    final waiting = day?.results.where((one) => one.mayUndo(now)) ?? const [];
    if (waiting.isEmpty) return;
    // بعدها بلحظة، فلا يسبق مؤقت الهاتف ساعته
    const moment = Duration(milliseconds: 50);
    _release = Timer(waiting.first.releasedAt.difference(now) + moment, this.now);
  }

  PhoneStore get _store => ref.read(storeProvider);
  Api get _api => ref.read(apiProvider);
}

final daySyncProvider = NotifierProvider<DaySync, ApiFailure?>(
  DaySync.new,
  dependencies: [courierProvider, workDayProvider],
);

String _instant(DateTime at) => at.toUtc().toIso8601String();

extension on KeptReport {
  Json get body => {
    'requestId': requestId,
    'kind': kind.code,
    'at': _instant(at),
    'sentAt': _instant(clock.now()),
    'number': ?number,
    'amount': ?amount,
    'place': ?place,
    'lat': ?lat,
    'lng': ?lng,
  };
}

extension on RecordedResult {
  Json get body => {
    'requestId': requestId,
    'number': number,
    'result': result.code,
    'at': _instant(at),
    'knownAt': knownAt,
    'collected': ?collected,
    'approvalCode': ?approvalCode,
    'reason': ?reason?.code,
    'reasonId': ?reasonId,
    'feePaid': ?feePaid,
    'postponedTo': ?postponedTo,
    'note': ?note,
    'lat': ?lat,
    'lng': ?lng,
  };
}
