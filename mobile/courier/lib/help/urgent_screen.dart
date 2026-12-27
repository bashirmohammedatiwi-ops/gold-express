import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/work_day.dart';
import '../reach.dart';
import 'my_report.dart';
import 'report.dart';
import 'report_status.dart';

/// واقف ينتظر من يكلمه: ضغطة واحدة ترسل البلاغ وموقعه، ثم يظهر رد الفرع مكانها
mixin _Urgent<T extends ConsumerStatefulWidget> on ConsumerState<T>, Submitting<T> {
  CourierReportKind get kind;

  WorkDay? get day => ref.watch(workDayProvider);
  List<MyReport> get reports => [
    for (final report in day?.reports ?? const <MyReport>[])
      if (report.kind == kind) report,
  ];

  /// لا يرسل ثانياً وهو ينتظر رد الأول
  bool get isWaiting => reports.any((one) => one.isAwaited);

  void back() => context.go('/help');

  Widget sendButton(String label, {ButtonKind kind = ButtonKind.gold}) => AppButton(
    label,
    kind: kind,
    icon: LucideIcons.mapPin,
    isBusy: isBusy,
    onPressed: () => submit(() => ref.read(reporterProvider).send(this.kind)),
  );

  Widget? get callBranch => switch (day?.server.branchPhone) {
    final phone? => CallButton('اتصل بالفرع', phone),
    null => null,
  };
}

class DangerScreen extends ConsumerStatefulWidget {
  const DangerScreen({super.key});

  @override
  ConsumerState<DangerScreen> createState() => _DangerScreenState();
}

class _DangerScreenState extends ConsumerState<DangerScreen> with Submitting, _Urgent {
  @override
  CourierReportKind get kind => CourierReportKind.danger;

  @override
  Widget build(BuildContext context) {
    final ambulance = day?.server.emergencyPhone;
    return AppScreen(
      title: 'ابتعد عن الخطر أولاً',
      isAlarm: true,
      onBack: back,
      below: Text(
        'لا تدافع عن النقد أو الشحنات. إذا كنت مصاباً اتصل بالإسعاف قبل كل شيء.',
        style: Texts.body.copyWith(fontSize: 18, color: Palette.onHero),
      ),
      children: [
        // حياته قبل كل شيء، فالذهبي للإسعاف متى كان رقمه معروفاً
        if (ambulance != null)
          CallButton('اتصل بالإسعاف $ambulance', ambulance, kind: ButtonKind.gold),
        if (!isWaiting)
          sendButton(
            'أرسل موقعي للفرع الآن',
            kind: ambulance == null ? ButtonKind.gold : ButtonKind.brand,
          ),
        ?callBranch,
        ?failureNotice,
        for (final report in reports) ReportCard(report),
        if (reports.isEmpty)
          Text(
            'لا تكمل دربك حتى يكلمك أحدهم.',
            style: Texts.body.copyWith(color: context.palette.muted),
          ),
      ],
    );
  }
}

class BrokenVehicleScreen extends ConsumerStatefulWidget {
  const BrokenVehicleScreen({super.key});

  @override
  ConsumerState<BrokenVehicleScreen> createState() => _BrokenVehicleScreenState();
}

class _BrokenVehicleScreenState extends ConsumerState<BrokenVehicleScreen>
    with Submitting, _Urgent {
  @override
  CourierReportKind get kind => CourierReportKind.vehicle;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: kind.label,
    onBack: back,
    footer: [?failureNotice, if (!isWaiting) sendButton('أبلغ الفرع بمكاني'), ?callBranch],
    children: [
      const Milestone(
        'نرسل زميلاً إليك',
        stamp: Stamp.of(LucideIcons.bike, tone: Tone.warn),
        text: 'يمسح شحناتك واحدة واحدة. تبقى بعهدتك حتى يمسحها، والنقد تسلّمه أنت.',
      ),
      for (final report in reports) ReportCard(report),
    ],
  );
}
