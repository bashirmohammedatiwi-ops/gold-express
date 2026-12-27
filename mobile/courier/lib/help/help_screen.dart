import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import '../reach.dart';
import 'my_report.dart';
import 'report_status.dart';

String _screenOf(CourierReportKind kind) => '/help/${kind.code}';

/// مشكلته هو، لا مشكلة شحنة عند زبون: خطر، أو شيء فقده، أو مركبته
class HelpScreen extends ConsumerWidget {
  const HelpScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final day = ref.watch(workDayProvider);
    ChoiceTile topic(CourierReportKind kind, IconData icon, Tone tone) =>
        ChoiceTile(kind.label, icon: icon, tone: tone, onTap: () => context.go(_screenOf(kind)));
    return AppScreen(
      title: 'ماذا حدث؟',
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        if (day?.server.branchPhone case final phone?)
          CallButton('اتصل بالفرع', phone, kind: ButtonKind.brand),
      ],
      children: [
        _Danger(onTap: () => context.go(_screenOf(CourierReportKind.danger))),
        _Pair(
          topic(CourierReportKind.lost, LucideIcons.packageX, Tone.warn),
          topic(CourierReportKind.cash, LucideIcons.banknote, Tone.warn),
        ),
        _Pair(
          topic(CourierReportKind.vehicle, LucideIcons.bike, Tone.warn),
          ChoiceTile(
            'آخذ شحنات زميل',
            icon: LucideIcons.scanBarcode,
            onTap: () => context.go('/help/take'),
          ),
        ),
        if (day != null && day.reports.isNotEmpty)
          AppCard.rows([for (final report in day.reports) _ReportRow(report)]),
        Text(
          'مشكلة مع زبون؟ افتح اسمه من قائمتك، ثم «لم تُسلَّم» أو «شيء مختلف».',
          style: Texts.body.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}

/// أول ما تقع عليه عينه، وحده بلون الخطر
class _Danger extends StatelessWidget {
  const _Danger({required this.onTap});
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: Material(
          color: palette.badWash,
          borderRadius: context.shape.card,
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 84),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
                child: Row(
                  spacing: 14,
                  children: [
                    Icon(LucideIcons.siren, size: 30, color: palette.bad),
                    Expanded(
                      child: Text(
                        CourierReportKind.danger.label,
                        style: Texts.title.copyWith(color: palette.bad),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _Pair extends StatelessWidget {
  const _Pair(this.first, this.second);
  final Widget first;
  final Widget second;

  @override
  Widget build(BuildContext context) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Expanded(child: first),
        Expanded(child: second),
      ],
    ),
  );
}

/// بلاغ سابق، ويُفتح في شاشة موضوعه
class _ReportRow extends StatelessWidget {
  const _ReportRow(this.report);
  final MyReport report;

  @override
  Widget build(BuildContext context) => LineRow(
    mark: Dot(switch (report) {
      MyReport(refusal: final _?) => Tone.bad,
      MyReport(server: null) || MyReport(isAwaited: true) => Tone.warn,
      _ => Tone.good,
    }),
    title: report.kind.label,
    note: reportStage(report),
    onTap: () => context.go(_screenOf(report.kind)),
  );
}
