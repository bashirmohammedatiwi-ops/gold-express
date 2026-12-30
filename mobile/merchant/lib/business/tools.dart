import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import '../home/where_now.dart';
import '../scan/paper_screen.dart';
import '../session/me.dart';
import '../shipments/prepare_screen.dart';
import '../shipments/shipment_data.dart';

enum MerchantTool {
  create('إنشاء شحنة', LucideIcons.packagePlus, '/new'),
  printQueue('جاهز للطباعة', LucideIcons.printer, '/orders'),
  transport('جاهز للنقل', LucideIcons.truck, '/batch'),
  scan('امسح شحنة', LucideIcons.scanBarcode, '/scan'),
  handovers('سجل التسليم', LucideIcons.history, '/handovers'),
  report('التقارير', LucideIcons.chartNoAxesCombined, '/business/report'),
  customers('زبائني', LucideIcons.users, '/business/customers'),
  prices('أسعار التوصيل', LucideIcons.truck, '/business/prices'),
  returns('الرواجع', LucideIcons.packageOpen, '/business/returns'),
  papers('جرد الوصولات', LucideIcons.clipboardCheck, papersPath),
  uploads('استيراد ملف', LucideIcons.fileSpreadsheet, '/uploads');

  const MerchantTool(this.label, this.icon, this.path);
  final String label;
  final IconData icon;
  final String path;

  bool available(MemberNow now) =>
      !now.isActivating &&
      switch (this) {
        create || uploads => now.isMerchantActive && now.can(MemberPower.shipmentsCreate),
        printQueue => mayPrepare(now, OrderSlice.unprinted),
        transport || handovers => now.can(MemberPower.shipmentsHandover),
        prices => now.can(MemberPower.feeRead),
        papers => mayCheckPapers(now),
        _ => now.can(MemberPower.shipmentsRead),
      };

  void open(BuildContext context, WidgetRef ref) {
    final now = ref.read(nowProvider);
    if (!available(now)) return;
    if (this == printQueue) {
      openOrders(context, ref, OwnView.running, slice: OrderSlice.unprinted);
    } else if (this == create) {
      context.go(path);
    } else {
      context.push(path);
    }
  }
}

const _storage = FlutterSecureStorage();
String _key(int member) => 'merchant_actions_v1_$member';

// يُحفظ ترتيب أسماء الأدوات فقط. الصلاحيات الحالية تحدّد ما يُعرض في كل مرة.
final _saved = FutureProvider.autoDispose.family<List<String>, int>((ref, member) async {
  final value = await _storage.read(key: _key(member));
  return value?.split(',') ?? const [];
});

List<MerchantTool> _allowed(MemberNow now) =>
    MerchantTool.values.where((t) => t.available(now)).toList();

List<MerchantTool> _pins(List<MerchantTool> tools, List<String> first) =>
    {for (final key in first) ...tools.where((t) => t.name == key), ...tools}.take(3).toList();

class QuickTools extends ConsumerWidget {
  const QuickTools({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final tools = _allowed(now);
    final shown = _pins(tools, ref.watch(_saved(now.memberId)).value ?? const []);
    final actions = [
      for (final tool in shown)
        _Shortcut(
          tool,
          count: switch (tool) {
            MerchantTool.printQueue => ref.watch(countsProvider).value?.unprinted,
            MerchantTool.transport => switch (ref.watch(handoverWorkProvider).value) {
              final work? => readyToMove(work),
              null => null,
            },
            _ => null,
          },
          onTap: () => tool.open(context, ref),
        ),
    ];
    return LayoutBuilder(
      builder: (context, box) {
        final scale = MediaQuery.textScalerOf(context).scale(1);
        if (scale > 1.3 || box.maxWidth < 275) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 8,
            children: actions,
          );
        }
        return Row(spacing: 8, children: [for (final item in actions) Expanded(child: item)]);
      },
    );
  }
}

class _Shortcut extends StatelessWidget {
  const _Shortcut(this.tool, {required this.count, required this.onTap});
  final MerchantTool tool;
  final int? count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final primary = tool == MerchantTool.create;
    final color = primary ? Palette.onGold : palette.link;
    final name = Text(
      tool.label,
      textAlign: TextAlign.center,
      style: Texts.small.copyWith(color: color, fontWeight: FontWeight.w700),
    );
    final mark = Row(
      mainAxisSize: MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      spacing: 7,
      children: [
        Icon(tool.icon, size: 23, color: color),
        if (count case final value?)
          Flexible(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                formatNumber(value),
                style: Texts.figure.copyWith(fontSize: 20, color: color),
              ),
            ),
          ),
      ],
    );
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: Material(
          borderRadius: Shape.control,
          color: primary ? Palette.gold : palette.wash,
          child: InkWell(
            borderRadius: Shape.control,
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
              child: LayoutBuilder(
                builder: (context, box) =>
                    box.maxWidth > 195 && MediaQuery.textScalerOf(context).scale(1) > 1.3
                    ? Row(
                        mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                        spacing: 10,
                        children: [
                          Flexible(child: mark),
                          Flexible(flex: 2, child: name),
                        ],
                      )
                    : Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        spacing: 7,
                        children: [mark, name],
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

Future<void> openTools(BuildContext context, WidgetRef ref, {bool customize = false}) async {
  final now = ref.read(nowProvider);
  final tools = _allowed(now);
  final chosen = await showSheet<MerchantTool>(
    context,
    title: 'أدوات المتجر',
    child: _Picker(now.memberId, tools, customize: customize),
  );
  if (!context.mounted || chosen == null || ref.read(workplaceProvider) != now.memberId) return;
  chosen.open(context, ref);
}

class _Picker extends ConsumerStatefulWidget {
  const _Picker(this.member, this.tools, {required this.customize});
  final int member;
  final List<MerchantTool> tools;
  final bool customize;
  @override
  ConsumerState<_Picker> createState() => _PickerState();
}

class _PickerState extends ConsumerState<_Picker> {
  List<MerchantTool>? _editing;
  bool _busy = false;
  String? _error;
  Future<void> _save() async {
    final tools = _editing;
    if (tools == null || tools.length != 3 || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await _storage.write(key: _key(widget.member), value: tools.map((t) => t.name).join(','));
      if (!mounted) return;
      ref.invalidate(_saved(widget.member));
      Navigator.of(context).pop();
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'تعذّر حفظ الاختصارات على الهاتف. حاول مرة ثانية.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final saved = ref.watch(_saved(widget.member));
    final tools = widget.tools;
    final selected = _editing;
    final pins = selected ?? _pins(tools, saved.value ?? const []);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 15,
      children: [
        if (selected != null)
          Text(
            'اختر 3 أدوات حسب ترتيب ظهورها في الرئيسية. اضغط المحدّدة لإزالتها. (${selected.length}/3)',
            style: Texts.small,
          ),
        _Grid(
          columns: 3,
          children: [
            for (final tool in tools)
              _Button(
                tool.label,
                tool.icon,
                rank: selected == null ? null : selected.indexOf(tool) + 1,
                onTap: _busy
                    ? null
                    : () => selected == null
                          ? Navigator.of(context).pop(tool)
                          : setState(() {
                              if (!selected.remove(tool)) {
                                if (selected.length == 3) {
                                  _error = 'أزل اختصاراً أولاً';
                                  return;
                                }
                                selected.add(tool);
                              }
                              _error = null;
                            }),
              ),
          ],
        ),
        if (_error case final error?) Notice(error, tone: Tone.warn),
        if (selected != null) ...[
          AppButton(
            'حفظ الاختصارات',
            kind: ButtonKind.gold,
            isBusy: _busy,
            onPressed: selected.length == 3 ? _save : null,
          ),
          AppButton(
            'استعادة الترتيب الأصلي',
            kind: ButtonKind.quiet,
            onPressed: _busy
                ? null
                : () => setState(() {
                    _editing = tools.take(3).toList();
                    _error = null;
                  }),
          ),
        ] else if (widget.customize && tools.length > 3)
          AppButton(
            'تخصيص اختصارات الرئيسية',
            icon: LucideIcons.slidersHorizontal,
            kind: ButtonKind.plain,
            onPressed: saved.isLoading ? null : () => setState(() => _editing = pins),
          ),
      ],
    );
  }
}

class _Grid extends StatelessWidget {
  const _Grid({required this.columns, required this.children});
  final int columns;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final scale = MediaQuery.textScalerOf(context).scale(1);
      final cols = scale > 1.8
          ? 1
          : scale > 1.24 || box.maxWidth / columns < 76
          ? 2
          : columns;
      return Wrap(
        runSpacing: 12,
        children: [
          for (final child in children) SizedBox(width: box.maxWidth / cols, child: child),
        ],
      );
    },
  );
}

class _Button extends StatelessWidget {
  const _Button(this.name, this.icon, {this.rank, required this.onTap});
  final IconData icon;
  final String name;
  final int? rank;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final p = context.palette;
    final active = (rank ?? 0) > 0;
    final gold = icon == MerchantTool.create.icon || icon == MerchantTool.report.icon;
    return Semantics(
      button: true,
      selected: rank == null ? null : active,
      child: InkWell(
        onTap: onTap,
        borderRadius: Shape.control,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 2),
          child: Column(
            spacing: 5,
            children: [
              Stack(
                clipBehavior: Clip.none,
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: active
                          ? p.hero
                          : gold
                          ? p.goldWash
                          : p.wash,
                      borderRadius: const BorderRadius.all(Radius.circular(17)),
                    ),
                    alignment: Alignment.center,
                    child: Icon(
                      icon,
                      size: 24,
                      color: active
                          ? Palette.onHero
                          : gold
                          ? p.goldText
                          : p.link,
                    ),
                  ),
                  if (active)
                    PositionedDirectional(
                      top: -5,
                      end: -6,
                      child: CircleAvatar(
                        radius: 11,
                        backgroundColor: Palette.gold,
                        child: Text(
                          '$rank',
                          style: Texts.small.copyWith(
                            color: Palette.onGold,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
              Text(
                name,
                textAlign: TextAlign.center,
                style: Texts.small.copyWith(fontWeight: FontWeight.w600),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
