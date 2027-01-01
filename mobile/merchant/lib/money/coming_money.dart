import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../home/where_now.dart';
import '../session/me.dart';
import 'place_screen.dart';

/// ما يأتيه بعد الجاهز، وأين هو الآن. كل سطر يفتح طلباته
class ComingMoney extends ConsumerWidget {
  const ComingMoney(this.money, {super.key});
  final OwnMoney money;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final OwnMoney(:waiting, :reserved, :held, :owes, :expected, :open) = money;
    final readsOrders = ref.watch(nowProvider).can(MemberPower.shipmentsRead);
    return AppCard.rows([
      _Place(DuePlace.waiting, waiting, const DiamondIcon(LucideIcons.bike, tone: Tone.warn)),
      // المحجوز لطلبه المفتوح مكتوب في بطاقته فوقها
      if (reserved != 0 && reserved != open?.amount)
        _Place(DuePlace.reserved, reserved, const DiamondIcon(LucideIcons.fileText)),
      if (held != 0)
        _Place(DuePlace.held, held, const DiamondIcon(LucideIcons.search, tone: Tone.bad)),
      LineRow(
        title: 'طلبات لم تصل بعد',
        note: 'يصير لك إذا استلمها الزبائن',
        mark: const DiamondIcon(LucideIcons.package),
        aside: _Amount(expected),
        onTap: readsOrders && expected != 0
            ? () => openOrders(context, ref, OwnView.running)
            : null,
      ),
      if (owes != 0)
        LineRow(
          title: 'عليك',
          note: 'نخصمه من أول مال يصل',
          mark: const DiamondIcon(LucideIcons.minus, tone: Tone.bad),
          aside: _Amount(-owes),
          onTap: () => context.go('/money/places/${DuePlace.available.code}'),
        ),
    ]);
  }
}

class _Place extends StatelessWidget {
  const _Place(this.place, this.amount, this.mark);
  final DuePlace place;
  final int amount;
  final Widget mark;

  @override
  Widget build(BuildContext context) => LineRow(
    title: placeTitles[place]!.$1,
    note: placeTitles[place]!.$2,
    mark: mark,
    aside: _Amount(amount),
    // ما ليس فيه شيء لا يُفتح
    onTap: amount == 0 ? null : () => context.go('/money/places/${place.code}'),
  );
}

class _Amount extends StatelessWidget {
  const _Amount(this.amount);
  final int amount;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: BoxConstraints(maxWidth: MediaQuery.sizeOf(context).width * .40),
    child: FittedBox(
      fit: BoxFit.scaleDown,
      child: Text(
        formatNumber(amount),
        textDirection: TextDirection.ltr,
        style: Texts.figure.copyWith(fontSize: 20, color: amount < 0 ? context.palette.bad : null),
      ),
    ),
  );
}
