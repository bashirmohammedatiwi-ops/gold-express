import 'dart:async';

import 'package:clock/clock.dart';
import 'package:dahab_kit/dahab_kit.dart';
import 'package:drift/drift.dart' show Value;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/current_stop.dart';
import '../day/delivered_moment.dart';
import '../day/work_day.dart';
import '../location.dart';
import '../store/phone_store.dart';
import 'proofing.dart';

/// شاشة تسجل نتيجة: تُحفظ في الهاتف مرة واحدة، ثم يُفتح الزبون التالي وحده
mixin Recording<W extends ConsumerStatefulWidget> on ConsumerState<W> {
  bool _isRecorded = false;

  /// withIt: بقية طلبه، تأخذ النتيجة نفسها كل واحدة برقمها. ما قُبض وما صُوّر لأولها وحدها
  Future<void> record(
    WorkStop stop,
    CourierResult result, {
    int? collected,
    FailureReason? reason,
    int? reasonId,
    String? reasonText,
    int? feePaid,
    String? postponedTo,
    String? note,
    List<TakenPhoto> photos = const [],
    List<WorkStop> withIt = const [],
  }) async {
    if (_isRecorded) return;
    _isRecorded = true;
    final day = ref.read(workDayProvider)!;
    final router = GoRouter.of(context);
    final scope = ProviderScope.containerOf(context, listen: false);
    final store = ref.read(storeProvider);
    final locate = ref.read(locateProvider);
    final isStill = MediaQuery.disableAnimationsOf(context);
    final at = clock.now();
    ResultsCompanion of(WorkStop one) => ResultsCompanion.insert(
      requestId: '',
      courierId: day.server.courierId,
      number: one.number,
      recipientName: Value(one.name),
      result: result,
      at: at,
      knownAt: day.server.at,
      reason: Value(reason),
      reasonId: Value(reasonId),
      reasonText: Value(reasonText),
      postponedTo: Value(postponedTo),
      note: Value(note),
    );
    // النتيجة لا تنتظر الموقع. يلحقها قبل أن تنتهي مهلة التراجع وتُرسل
    final requestIds = await store.transaction(
      () async => [
        await store.record(
          of(stop).copyWith(
            collected: Value(collected),
            approvalCode: Value(collected == null ? null : stop.heard?.code),
            feePaid: Value(feePaid),
          ),
          photos: photos,
        ),
        for (final one in withIt) await store.record(of(one)),
      ],
    );
    unawaited(
      locate(undoTime).then((here) async {
        if (here == null) return scope.invalidate(locationBlockedProvider);
        for (final requestId in requestIds) {
          await store.locateResult(requestId, here);
        }
      }),
    );
    scope.read(currentStopProvider.notifier).after(stop, withIt);
    if (result == CourierResult.deliver && !isStill) {
      scope.read(deliveredNowProvider.notifier).show(_delivered(day, stop, collected ?? 0));
    }
    router.go('/day');
    // انتهى هذا الباب. الرمز الصحيح يعرفه السيرفر إذا تراجع عنها
    scope.invalidate(proofingProvider(stop.number));
  }
}

/// day كما كان قبل التسجيل، فيُزاد عليه ما حدث الآن
Delivered _delivered(WorkDay day, WorkStop stop, int collected) => Delivered(
  name: stop.name,
  collected: collected,
  left: day.toVisit.where((one) => one.number != stop.number).length,
  next: day.nextAfter(stop)?.name,
);

/// إلى شاشة الشحنة. والذي أمامه الآن شاشته هي الأولى
void backToStop(BuildContext context, WidgetRef ref, String number) =>
    context.go(ref.read(currentStopProvider)?.number == number ? '/day' : '/day/$number');

/// ما تعرضه شاشات الشحنة كلها: الشحنة، أو أنها لم تعد معه
class OfStop extends ConsumerWidget {
  const OfStop(this.number, {super.key, required this.builder});
  final String number;
  final Widget Function(BuildContext context, WorkDay day, WorkStop stop) builder;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider);
    final stop = day?.stopOf(number);
    if (day != null && stop != null) return builder(context, day, stop);
    return AppScreen(
      title: 'الشحنة',
      onBack: () => context.go('/day'),
      children: const [
        AppCard(children: [Text('لم تعد هذه الشحنة في قائمتك.')]),
      ],
    );
  }
}
