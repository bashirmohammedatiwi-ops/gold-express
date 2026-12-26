import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// ما يقدر أن يسحبه الآن، على أزرق الرأس: في «مالي» وفي الرئيسية
class AvailableAmount extends StatelessWidget {
  const AvailableAmount(this.money, {super.key});
  final OwnMoney money;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          money.payeeName == null ? 'تقدر تسحب الآن' : 'وصل، ويخرج لشريكك',
          style: Texts.body.copyWith(color: Palette.onHeroMuted),
        ),
        FittedBox(
          child: Text(
            formatNumber(money.available),
            style: Texts.figure.copyWith(fontSize: 46, color: Palette.onHero),
          ),
        ),
      ],
    ),
  );
}
