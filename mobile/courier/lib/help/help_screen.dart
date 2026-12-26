import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import 'lost_cash_form.dart';
import 'report.dart';
import 'report_status.dart';
import 'which_stop.dart';

const _topics = [
  (CourierReportKind.danger, LucideIcons.siren),
  (CourierReportKind.lost, LucideIcons.packageX),
  (CourierReportKind.cash, LucideIcons.banknote),
  (CourierReportKind.vehicle, LucideIcons.bike),
];

/// مشكلته هو، لا مشكلة شحنة عند زبون: خطر، أو شيء فقده، أو مركبته
class HelpScreen extends ConsumerStatefulWidget {
  const HelpScreen({super.key});

  @override
  ConsumerState<HelpScreen> createState() => _HelpScreenState();
}

class _HelpScreenState extends ConsumerState<HelpScreen> {
  CourierReportKind? _open;

  @override
  Widget build(BuildContext context) {
    final day = ref.watch(workDayProvider);
    final phone = day?.server.branchPhone;
    return AppScreen(
      title: 'المساعدة',
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        if (phone != null)
          AppButton(
            'اتصل بالفرع',
            icon: LucideIcons.phone,
            onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
          ),
      ],
      children: [
        for (final (kind, icon) in _topics)
          _Topic(
            kind,
            icon: icon,
            isOpen: _open == kind,
            onToggle: () => setState(() => _open = _open == kind ? null : kind),
            children: [
              if (day != null) ...[
                for (final report in day.reports)
                  if (report.kind == kind) ReportStatus(report),
                switch (kind) {
                  CourierReportKind.lost => _Lost(day),
                  CourierReportKind.cash => const LostCashForm(),
                  _ => _Urgent(kind, day),
                },
              ],
            ],
          ),
        AppCard.rows([
          LineRow(
            title: 'آخذ شحنات زميل',
            note: 'تعطلت مركبته أو احتاج من يكمل عنه. امسحها أمامه واحدة واحدة',
            mark: const Icon(LucideIcons.scanBarcode, size: 26),
            onTap: () => context.go('/help/take'),
          ),
        ]),
        Text(
          'مشكلة مع زبون؟ افتح اسمه من قائمتك، ثم «لم تُسلَّم» أو «شيء مختلف».',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}

/// عنوان كبير يفتح ما تحته، وواحد مفتوح في كل مرة
class _Topic extends StatelessWidget {
  const _Topic(
    this.kind, {
    required this.icon,
    required this.isOpen,
    required this.onToggle,
    required this.children,
  });
  final CourierReportKind kind;
  final IconData icon;
  final bool isOpen;
  final VoidCallback onToggle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => AppCard(
    padding: const EdgeInsets.symmetric(horizontal: 20),
    spacing: 0,
    children: [
      Semantics(
        expanded: isOpen,
        child: LineRow(
          title: kind.label,
          mark: Icon(icon, size: 28),
          aside: Icon(isOpen ? LucideIcons.chevronDown : LucideIcons.chevronLeft, size: 22),
          onTap: onToggle,
        ),
      ),
      if (isOpen)
        Padding(
          padding: const EdgeInsets.only(bottom: 18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: children,
          ),
        ),
    ],
  );
}

/// ضغطة واحدة ترسل البلاغ وموقعه. وبعدها يظهر رد الفرع مكانها
class _Urgent extends ConsumerStatefulWidget {
  const _Urgent(this.kind, this.day);
  final CourierReportKind kind;
  final WorkDay day;

  @override
  ConsumerState<_Urgent> createState() => _UrgentState();
}

class _UrgentState extends ConsumerState<_Urgent> with Submitting {
  String get _emergency => widget.day.server.emergencyPhone;

  @override
  Widget build(BuildContext context) {
    final isDanger = widget.kind == CourierReportKind.danger;
    final isWaiting = widget.day.reports.any((one) => one.kind == widget.kind && one.isAwaited);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        Text(
          isDanger
              ? 'ابتعد عن الخطر. لا تدافع عن النقد أو الشحنات. إذا كنت مصاباً اتصل بالإسعاف أولاً.'
              : 'يأتيك مندوب آخر ويمسح شحناتك واحدة واحدة. تبقى بعهدتك حتى يمسحها، والنقد تسلّمه أنت.',
        ),
        if (isDanger)
          AppButton(
            'اتصل بالإسعاف $_emergency',
            icon: LucideIcons.phone,
            kind: ButtonKind.danger,
            onPressed: () => launchUrl(Uri(scheme: 'tel', path: _emergency)),
          ),
        if (!isWaiting)
          AppButton(
            isDanger ? 'أرسل موقعي الآن' : 'أبلغ الفرع بمكاني',
            icon: LucideIcons.mapPin,
            kind: isDanger ? ButtonKind.gold : ButtonKind.brand,
            isBusy: isBusy,
            onPressed: () => submit(() => ref.read(reporterProvider).send(widget.kind)),
          ),
      ],
    );
  }
}

class _Lost extends ConsumerWidget {
  const _Lost(this.day);
  final WorkDay day;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final reported = {for (final report in day.reports) report.number};
    final stops = day.stops.where((stop) => !reported.contains(stop.number)).toList();
    if (stops.isEmpty) return const Text('لا شحنات معك الآن.');
    return AppButton(
      'أي شحنة؟',
      onPressed: () async {
        final number = await showSheet<String>(
          context,
          title: 'أي شحنة فقدت؟',
          child: WhichStop(stops),
        );
        if (number == null || !context.mounted) return;
        await ref.read(reporterProvider).send(CourierReportKind.lost, number: number);
      },
    );
  }
}
