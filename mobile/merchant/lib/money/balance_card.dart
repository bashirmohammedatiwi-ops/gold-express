import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

import 'withdrawal.dart';

/// لا نجمع ما لم يُسلّم مع ما يستطيع سحبه. المستحق والجاهز كما أرسلهما الفرع.
class BalanceCard extends StatelessWidget {
  const BalanceCard(this.money, {super.key});
  final OwnMoney money;

  @override
  Widget build(BuildContext context) {
    final small = Texts.small.copyWith(color: Palette.onHeroMuted);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: Shape.card,
        color: Palette.onHero.withValues(alpha: .08),
        border: Border.all(color: Palette.onHero.withValues(alpha: .20)),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 8,
          children: [
            Row(
              spacing: 8,
              children: [
                const Icon(LucideIcons.wallet, size: 19, color: Palette.gold),
                Expanded(
                  child: Text(
                    availableLabel(money),
                    style: Texts.strong.copyWith(color: Palette.onHero),
                  ),
                ),
              ],
            ),
            FittedBox(
              fit: BoxFit.scaleDown,
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.baseline,
                textBaseline: TextBaseline.alphabetic,
                spacing: 10,
                children: [
                  Text(
                    formatNumber(money.available),
                    textDirection: TextDirection.ltr,
                    style: Texts.figure.copyWith(color: Palette.onHero, fontSize: 40),
                  ),
                  Text('د.ع', style: Texts.strong.copyWith(color: Palette.gold)),
                ],
              ),
            ),
            if (money.due != money.available)
              Text('من كل المستحق لك: ${formatNumber(money.due)}', style: small),
          ],
        ),
      ),
    );
  }
}
