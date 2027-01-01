import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../help/help_data.dart';
import '../scan/paper_screen.dart';
import '../session/me.dart';

/// أبواب «المزيد» التي قد يحتاجها كل يوم. أربعة منها في الرئيسية، ويختارها هو.
/// ما له قسم في الأسفل ليس بينها
enum MerchantTool {
  scan('امسح ملصقاً', LucideIcons.scanBarcode, '/scan'),
  prices('أسعار التوصيل', LucideIcons.banknote, '/business/prices'),
  customers('زبائني', LucideIcons.users, '/business/customers'),
  help('المساعدة', LucideIcons.headset, '/help'),
  report('التقارير', LucideIcons.chartNoAxesCombined, '/business/report'),
  returns('الرواجع', LucideIcons.packageOpen, '/business/returns'),
  handovers('ما سلّمته واستلمته', LucideIcons.history, '/handovers'),
  papers('طابق أوراق الوصولات', LucideIcons.clipboardCheck, papersPath),
  uploads('طلبات من Excel', LucideIcons.fileSpreadsheet, '/uploads');

  const MerchantTool(this.label, this.icon, this.path);
  final String label;
  final IconData icon;
  final String path;

  bool available(MemberNow now) =>
      !now.isActivating &&
      switch (this) {
        uploads => now.isMerchantActive && now.can(MemberPower.shipmentsCreate),
        handovers => now.can(MemberPower.shipmentsHandover),
        prices => now.can(MemberPower.feeRead),
        papers => mayCheckPapers(now),
        help => now.usesHelp,
        _ => now.can(MemberPower.shipmentsRead),
      };

  /// المساعدة أول شاشة في مكانها، وغيرها يُفتح فوق مكانه ويرجع إليه
  void open(BuildContext context) => this == help ? context.go(path) : context.push(path);
}

const _storage = FlutterSecureStorage();
String _key(int member) => 'merchant_actions_v1_$member';

/// كم اختصاراً في الرئيسية
const _places = 4;

// يُحفظ ترتيب أسماء الأدوات فقط. الصلاحيات الحالية تحدّد ما يُعرض في كل مرة.
final _saved = FutureProvider.autoDispose.family<List<String>, int>((ref, member) async {
  final value = await _storage.read(key: _key(member));
  return value?.split(',') ?? const [];
});

List<MerchantTool> _allowed(MemberNow now) =>
    MerchantTool.values.where((tool) => tool.available(now)).toList();

List<MerchantTool> _pins(List<MerchantTool> tools, List<String> first) => {
  for (final key in first) ...tools.where((tool) => tool.name == key),
  ...tools,
}.take(_places).toList();

/// أربعة أبواب بأسمائها تحت كل ما في الرئيسية
class QuickTools extends ConsumerWidget {
  const QuickTools({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final shown = _pins(_allowed(now), ref.watch(_saved(now.memberId)).value ?? const []);
    return LayoutBuilder(
      builder: (context, box) {
        const gap = 10.0;
        final isNarrow = MediaQuery.textScalerOf(context).scale(1) > 1.3 || box.maxWidth < 300;
        final width = isNarrow ? box.maxWidth : (box.maxWidth - gap) / 2;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final tool in shown)
              SizedBox(
                width: width,
                child: AppButton(
                  tool.label,
                  icon: tool.icon,
                  kind: ButtonKind.plain,
                  isSmall: true,
                  onPressed: () => tool.open(context),
                ),
              ),
          ],
        );
      },
    );
  }
}

/// يختار ما يظهر في رئيسيته وبأي ترتيب
Future<void> chooseShortcuts(BuildContext context, WidgetRef ref) {
  final now = ref.read(nowProvider);
  return showSheet<void>(
    context,
    title: 'اختصارات الرئيسية',
    child: _Picker(now.memberId, _allowed(now)),
  );
}

bool mayChooseShortcuts(MemberNow now) => _allowed(now).length > _places;

class _Picker extends ConsumerStatefulWidget {
  const _Picker(this.member, this.tools);
  final int member;
  final List<MerchantTool> tools;

  @override
  ConsumerState<_Picker> createState() => _PickerState();
}

class _PickerState extends ConsumerState<_Picker> {
  List<MerchantTool>? _chosen;
  bool _isBusy = false;
  String? _error;

  Future<void> _save(List<MerchantTool> tools) async {
    setState(() {
      _isBusy = true;
      _error = null;
    });
    try {
      await _storage.write(
        key: _key(widget.member),
        value: tools.map((tool) => tool.name).join(','),
      );
      if (!mounted) return;
      ref.invalidate(_saved(widget.member));
      Navigator.of(context).pop();
    } on Exception {
      if (!mounted) return;
      setState(() {
        _isBusy = false;
        _error = 'تعذّر الحفظ في الهاتف. حاول مرة ثانية.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final saved = ref.watch(_saved(widget.member));
    final chosen = _chosen ?? _pins(widget.tools, saved.value ?? const []);
    void toggle(MerchantTool tool) => setState(() {
      final next = [...chosen];
      if (!next.remove(tool)) next.add(tool);
      _chosen = next;
    });
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        Text('اختر $_places، وتظهر بترتيب اختيارك. (${chosen.length} من $_places)'),
        for (final tool in widget.tools)
          ChoiceRow(
            chosen.contains(tool) ? '${chosen.indexOf(tool) + 1}. ${tool.label}' : tool.label,
            isChosen: chosen.contains(tool),
            onTap: () {
              if (_isBusy || (!chosen.contains(tool) && chosen.length == _places)) return;
              toggle(tool);
            },
          ),
        if (_error case final error?) Notice(error, tone: Tone.bad),
        AppButton(
          'احفظ',
          kind: ButtonKind.gold,
          isBusy: _isBusy,
          onPressed: chosen.length == _places && !saved.isLoading ? () => _save(chosen) : null,
        ),
      ],
    );
  }
}
