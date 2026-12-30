import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../money/wallet_privacy.dart';
import '../session/me.dart';
import 'business_list.dart';
import 'report_period.dart';
import 'report_split.dart';

class ReportScreen extends ConsumerWidget {
  const ReportScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsRead) || now.isActivating) {
      return AppScreen(
        title: 'التقارير',
        onBack: () => backFromBusiness(context),
        children: const [Notice('التقرير غير متاح لهذا الحساب.')],
      );
    }
    return _Report(now, key: ValueKey(now.memberId));
  }
}

class _Report extends ConsumerStatefulWidget {
  const _Report(this.now, {super.key});
  final MemberNow now;
  @override
  ConsumerState<_Report> createState() => _ReportState();
}

class _ReportState extends ConsumerState<_Report> {
  ReportPeriod _period = PeriodPreset.week.of(iraqDay(DateTime.now()), null);
  bool _compare = false;

  Future<void> _pick() async {
    final next = await showSheet<ReportPeriod>(
      context,
      title: 'الفترة والمتجر',
      child: PeriodPicker(_period, widget.now),
    );
    if (next != null && mounted && next != _period) {
      setState(() => _period = next);
    }
  }

  void _orders(String title, Map<String, Object> filters) {
    if (ref.read(walletHiddenProvider)) return;
    if (filters['storeId'] != null &&
        _period.storeId != null &&
        filters['storeId'] != _period.storeId) {
      return;
    }
    FocusScope.of(context).unfocus();
    context.push(
      '/business/list',
      extra: BusinessList(
        memberId: widget.now.memberId,
        title: title,
        filters: {..._period.query, ...filters},
        note: 'تاريخ الإضافة · ${_period.label} · $_store',
      ),
    );
  }

  String get _store =>
      widget.now.stores.where((s) => s.id == _period.storeId).firstOrNull?.name ??
      (widget.now.stores.length == 1 ? widget.now.stores.single.name : 'كل المتاجر');

  @override
  Widget build(BuildContext context) {
    final now = widget.now;
    final hidden = ref.watch(walletHiddenProvider);
    // قائمة التفاصيل تُظهر مبالغ وتتيح التنزيل، لذا يُتاح فتحها بعد إظهار المال فقط.
    final OpenShipments? drillDown = hidden ? null : _orders;
    final today = iraqDay(DateTime.now());
    final provider = reportProvider((member: now.memberId, days: _period));
    final report = ref.watch(provider);
    final before = reportProvider((member: now.memberId, days: _period.preceding));
    final comparison = _compare ? ref.watch(before) : null;
    return AppScreen(
      title: 'التقارير',
      onBack: () => backFromBusiness(context),
      actions: [
        const WalletVisibility(),
        if (!hidden && now.can(MemberPower.exportsDownload))
          DownloadAction('my-report', filters: _period.query),
      ],
      onRefresh: () {
        if (_compare) ref.invalidate(before);
        return ref.refresh(provider.future);
      },
      children: [
        Material(
          color: context.palette.wash,
          borderRadius: Shape.control,
          child: InkWell(
            borderRadius: Shape.control,
            onTap: _pick,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
              child: Row(
                spacing: 10,
                children: [
                  Icon(LucideIcons.calendarDays, color: context.palette.link),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(_period.label, style: Texts.strong),
                        Text(
                          'تاريخ الإضافة · $_store',
                          style: Texts.small.copyWith(color: context.palette.muted),
                        ),
                      ],
                    ),
                  ),
                  Icon(LucideIcons.chevronDown, color: context.palette.link),
                ],
              ),
            ),
          ),
        ),
        ChoiceChips<ReportPeriod>(
          options: [
            for (final preset in const [
              PeriodPreset.today,
              PeriodPreset.week,
              PeriodPreset.thirty,
              PeriodPreset.ninety,
            ])
              (preset.of(today, _period.storeId), preset.label.replaceFirst('آخر ', '')),
          ],
          chosen: _period,
          wraps: true,
          onChoose: (next) => setState(() => _period = next),
        ),
        Loaded(
          report,
          onRetry: () => ref.invalidate(provider),
          builder: (data) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 14,
              children: [
                if (data.created == 0)
                  const Notice(
                    'لم تُضَف شحنات في هذه الفترة. جرّب فترة أو متجراً آخر.',
                    tone: Tone.neutral,
                  )
                else ...[
                  _Summary(data, drillDown),
                  if (hidden)
                    const Notice(
                      'المبالغ مخفية. أظهرها لفتح قوائم الشحنات وتنزيل التقرير.',
                      tone: Tone.neutral,
                    ),
                  if (!hidden) _Collection(data, fees: now.can(MemberPower.feeRead)),
                ],
                if (comparison != null)
                  Loaded(
                    comparison,
                    onRetry: () => ref.invalidate(before),
                    builder: (last) => _Comparison(data, last, _period.preceding.label),
                  ),
                AppButton(
                  _compare ? 'إغلاق المقارنة' : 'قارن بالفترة السابقة',
                  isSmall: true,
                  kind: ButtonKind.plain,
                  icon: LucideIcons.arrowLeftRight,
                  onPressed: () => setState(() => _compare = !_compare),
                ),
                if (data.created > 0)
                  ReportSplit(data, drillDown, hideMoney: hidden, key: ValueKey(_period)),
              ],
            );
          },
        ),
      ],
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary(this.data, this.open);
  final OwnBusinessReport data;
  final OpenShipments? open;

  @override
  Widget build(BuildContext context) {
    final percent = data.arrivedPerHundred;
    final large = MediaQuery.textScalerOf(context).scale(1) > 1.4;
    final p = context.palette;
    final info = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const Text('شحنات أضفتها', style: TextStyle(color: Palette.onHeroMuted)),
        FittedBox(
          fit: BoxFit.scaleDown,
          child: Text(
            formatNumber(data.created),
            style: Texts.figure.copyWith(color: Palette.onHero),
          ),
        ),
        Text(
          'منها ${formatNumber(data.arrived + data.returned)} وصلت أو رجعت',
          style: Texts.small.copyWith(color: Palette.onHeroMuted),
        ),
      ],
    );
    final ring = Column(
      mainAxisSize: MainAxisSize.min,
      spacing: 5,
      children: [
        SizedBox.square(
          dimension: 86,
          child: Stack(
            fit: StackFit.expand,
            children: [
              ExcludeSemantics(
                child: CircularProgressIndicator(
                  value: (percent ?? 0) / 100,
                  strokeCap: StrokeCap.round,
                  strokeWidth: 8,
                  color: Palette.gold,
                  backgroundColor: Palette.onHero.withValues(alpha: 0.20),
                ),
              ),
              Center(
                child: Padding(
                  padding: const EdgeInsets.all(6),
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      percent == null ? '—' : '$percent%',
                      textDirection: TextDirection.ltr,
                      style: Texts.title.copyWith(color: Palette.onHero),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        Text('نسبة التوصيل', style: Texts.small.copyWith(color: Palette.onHero)),
      ],
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Material(
          color: p.hero,
          borderRadius: Shape.card,
          child: InkWell(
            borderRadius: Shape.card,
            onTap: open == null ? null : () => open!('كل الشحنات', {'mark': 'created'}),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 18, horizontal: 20),
              child: large
                  ? Column(spacing: 15, children: [info, ring])
                  : Row(
                      spacing: 10,
                      children: [
                        Expanded(child: info),
                        ring,
                      ],
                    ),
            ),
          ),
        ),
        LayoutBuilder(
          builder: (context, box) {
            final width = large ? box.maxWidth : (box.maxWidth - 16) / 3;
            return Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final (name, value, color, bg, filter) in [
                  (
                    'وصلت',
                    data.arrived,
                    p.good,
                    p.goodWash,
                    {'place': 'arrived', 'mark': 'created'},
                  ),
                  ('جارية', data.running, p.link, p.wash, {'view': 'running'}),
                  ('راجعة', data.returned, p.back, p.backWash, {'mark': 'returned'}),
                ])
                  SizedBox(
                    width: width,
                    child: Material(
                      color: bg,
                      borderRadius: Shape.control,
                      child: InkWell(
                        borderRadius: Shape.control,
                        onTap: value == 0 || open == null ? null : () => open!(name, filter),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 9),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Expanded(
                                    child: Text(
                                      name,
                                      style: Texts.small.copyWith(
                                        color: color,
                                        fontWeight: FontWeight.w600,
                                      ),
                                    ),
                                  ),
                                  if (value > 0 && open != null)
                                    Icon(LucideIcons.chevronLeft, size: 16, color: color),
                                ],
                              ),
                              FittedBox(
                                fit: BoxFit.scaleDown,
                                child: Text(
                                  formatNumber(value),
                                  style: Texts.title.copyWith(color: color),
                                ),
                              ),
                              const SizedBox(height: 6),
                              ExcludeSemantics(
                                child: LinearProgressIndicator(
                                  value: value / data.created,
                                  minHeight: 5,
                                  borderRadius: Shape.pill,
                                  backgroundColor: color.withValues(alpha: .13),
                                  color: color,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
        if (data.cancelled + data.lost > 0)
          Text(
            'ملغاة ${formatNumber(data.cancelled)}   ·   مفقودة أو تالفة ${formatNumber(data.lost)}',
            style: Texts.small.copyWith(color: p.muted),
          ),
        Text(
          'نسبة التوصيل من الشحنات التي وصلت أو رجعت، وتشمل الراجعة بالطريق إليك.',
          style: Texts.small.copyWith(color: p.muted),
        ),
      ],
    );
  }
}

class _Collection extends StatelessWidget {
  const _Collection(this.data, {required this.fees});
  final OwnBusinessReport data;
  final bool fees;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 16),
      decoration: BoxDecoration(
        color: p.wash,
        border: Border.all(color: p.line),
        borderRadius: Shape.card,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 6,
        children: [
          const Text('حساب الشحنات الواصلة', style: Texts.strong),
          for (final (label, amount, strong) in [
            ('دفع الزبائن', data.collected, false),
            if (fees && data.fees != null) ('أجرة ما وصل', data.fees!, false),
            if (fees && data.net != null) ('صافي ما وصل', data.net!, true),
          ]) ...[
            if (strong) Divider(height: 6, color: p.line),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              spacing: 12,
              children: [
                Text(label, style: strong ? Texts.strong : Texts.body),
                Text(
                  '${formatNumber(amount)} د.ع',
                  style: strong
                      ? Texts.strong.copyWith(color: amount < 0 ? p.bad : p.good)
                      : Texts.body,
                ),
              ],
            ),
          ],
          Text(
            'هذه مبالغ الشحنات المضافة في الفترة، وقد تضم دفعات استلمتها سابقاً.',
            style: Texts.small.copyWith(color: p.muted),
          ),
        ],
      ),
    );
  }
}

class _Comparison extends StatelessWidget {
  const _Comparison(this.data, this.last, this.days);
  final OwnBusinessReport data, last;
  final String days;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    return AppCard(
      spacing: 9,
      children: [
        const Text('مقارنة بالفترة السابقة', style: Texts.strong),
        Text(days, style: Texts.small.copyWith(color: p.muted)),
        for (final (label, value, prior) in [
          ('أضفتها', data.created, last.created),
          ('وصلت', data.arrived, last.arrived),
          ('رجعت', data.returned, last.returned),
        ])
          Wrap(
            alignment: WrapAlignment.spaceBetween,
            spacing: 8,
            children: [
              Text(label),
              Text(
                '${formatNumber(prior)} ← ${formatNumber(value)}',
                textDirection: TextDirection.rtl,
              ),
              Text(
                value == prior
                    ? 'بلا تغيير'
                    : '${value > prior ? 'زيادة' : 'أقل'} ${formatNumber((value - prior).abs())}',
                style: Texts.body.copyWith(fontWeight: FontWeight.w600, color: p.link),
              ),
            ],
          ),
        const Text(
          'الفترتان حسب تاريخ الإضافة. بعض الشحنات الجديدة قد تبقى قيد التوصيل.',
          style: Texts.small,
        ),
      ],
    );
  }
}
