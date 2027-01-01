import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/shipment_form.dart';
import '../shop/shop_data.dart';

/// يختار من بضاعته المحفوظة، فيُكتب ما في الطرد على الملصق وحده ويُجمع ثمنه.
/// من لا قائمة له لا يراها
class GoodsCard extends ConsumerWidget {
  const GoodsCard(
    this.form, {
    super.key,
    required this.errorOf,
    required this.spot,
    required this.onChanged,
  });
  final ShipmentForm form;
  final ErrorOf errorOf;
  final Spot spot;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // تعذّر قراءتها لا يوقف الطلب: تبقى خانة البضاعة المكتوبة
    final known = ref.watch(ownGoodsProvider).value ?? const <OwnGood>[];
    final lines = form.goods;
    final left = [
      for (final good in known)
        if (good.isActive && !lines.any((line) => line.goodId == good.id)) good,
    ];
    if (lines.isEmpty && left.isEmpty) return const SizedBox.shrink();
    final seesFee = ref.watch(nowProvider).can(MemberPower.feeRead);

    void change(List<OwnShipmentGood> next) {
      form.changeGoods(next, known, fillsAmount: seesFee);
      onChanged();
    }

    Future<void> choose() async {
      final good = await showSheet<OwnGood>(context, title: 'اختر من بضاعتك', child: _Pick(left));
      if (good == null || !context.mounted) return;
      change([...lines, OwnShipmentGood(goodId: good.id, name: good.name, count: 1)]);
    }

    final sum = goodsSum(lines, known) ?? 0;
    return spot(
      'goods',
      AppCard(
        children: [
          Row(
            children: [
              const Expanded(child: Text('البضاعة', style: Texts.title)),
              if (sum > 0) Text(formatNumber(sum), style: Texts.strong),
            ],
          ),
          for (final line in lines)
            _Line(
              // الاسم من قائمته، لأن ما بقي في الهاتف بلا إنترنت يحفظ الرقم وحده
              known.where((one) => one.id == line.goodId).firstOrNull?.name ?? line.name,
              line.count,
              onCount: (count) => change([
                for (final other in lines)
                  if (other.goodId != line.goodId)
                    other
                  else if (count > 0)
                    OwnShipmentGood(goodId: line.goodId, name: line.name, count: count),
              ]),
            ),
          if (left.isNotEmpty && lines.length < mostGoodsLines)
            AppButton(
              lines.isEmpty ? 'اختر من بضاعتك' : 'أضف بضاعة أخرى',
              icon: LucideIcons.plus,
              kind: ButtonKind.plain,
              onPressed: choose,
            ),
          if (errorOf('goods') case final error?) Fault(error),
        ],
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.name, this.count, {required this.onCount});
  final String name;
  final int count;
  final ValueChanged<int> onCount;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(child: Text(name, style: Texts.strong)),
      _Step(
        count == 1 ? LucideIcons.trash2 : LucideIcons.minus,
        count == 1 ? 'احذف $name' : 'أنقص $name',
        () => onCount(count - 1),
      ),
      ConstrainedBox(
        constraints: const BoxConstraints(minWidth: 36),
        child: Semantics(
          liveRegion: true,
          child: Text(formatNumber(count), textAlign: TextAlign.center, style: Texts.strong),
        ),
      ),
      _Step(
        LucideIcons.plus,
        'زد $name',
        // كما يقبل السيرفر
        count < _most ? () => onCount(count + 1) : null,
      ),
    ],
  );
  static const _most = 999;
}

class _Step extends StatelessWidget {
  const _Step(this.icon, this.label, this.onPressed);
  final IconData icon;
  final String label;
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => IconButton(
    tooltip: label,
    onPressed: onPressed,
    constraints: const BoxConstraints.tightFor(width: 46, height: 46),
    style: IconButton.styleFrom(backgroundColor: context.palette.tint),
    icon: Icon(icon, size: 20, color: context.palette.link),
  );
}

class _Pick extends StatefulWidget {
  const _Pick(this.goods);
  final List<OwnGood> goods;

  @override
  State<_Pick> createState() => _PickState();
}

class _PickState extends State<_Pick> {
  /// يكفي للاختيار، والباقي يظهر بحرف
  static const _most = 30;
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final words = foldArabic(_q.trim());
    final found = widget.goods.where((one) => foldArabic(one.name).contains(words)).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        if (widget.goods.length > 8)
          SearchBox(hint: 'اسم البضاعة', onSearch: (text) => setState(() => _q = text)),
        if (found.isEmpty) const Notice('لا بضاعة بهذا الاسم.'),
        for (final good in found.take(_most))
          LineRow(
            title: good.name,
            aside: good.price == null ? null : Text(formatNumber(good.price!), style: Texts.strong),
            onTap: () => Navigator.pop(context, good),
          ),
        if (found.length > _most) const Text('اكتب جزءاً من الاسم لترى غيرها.', style: Texts.small),
      ],
    );
  }
}
