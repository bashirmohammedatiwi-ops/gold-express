import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart' show Value;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../day/day_sync.dart';
import '../session/session.dart';
import '../store/kept_reports.dart';
import '../store/phone_store.dart';
import '../location.dart';
import 'my_report.dart';

/// يُحفظ ويُرسل فوراً، والموقع يلحقه عندما يُعرف
class Reporter {
  const Reporter(this._ref);
  final Ref _ref;

  Future<void> send(CourierReportKind kind, {String? number, int? amount, String? place}) async {
    final store = _ref.read(storeProvider);
    final sync = _ref.read(daySyncProvider.notifier);
    final requestId = const Uuid().v4();
    await store.keepReport(
      ReportsCompanion.insert(
        requestId: requestId,
        courierId: _ref.read(courierProvider).id,
        kind: kind,
        at: clock.now(),
        number: Value(number),
        amount: Value(amount),
        place: Value(place),
      ),
    );
    final sent = sync.now();
    if (isUrgentReport(kind)) {
      final here = await _ref.read(locateProvider)(const Duration(seconds: 15));
      if (here != null) {
        await store.locateReport(requestId, lat: here.lat, lng: here.lng);
        if (_ref.mounted) await sync.now();
      }
    }
    await sent;
  }
}

final reporterProvider = Provider<Reporter>(
  Reporter.new,
  dependencies: [courierProvider, daySyncProvider],
);
