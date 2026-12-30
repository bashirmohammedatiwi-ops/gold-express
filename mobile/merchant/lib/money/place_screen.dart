import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'due_rows.dart';
import 'hero_amount.dart';
import 'money_data.dart';
import 'wallet_privacy.dart';

/// أسماء خانات الرصيد التي تُفتح
const placeTitles = {
  DuePlace.waiting: 'مع المندوبين',
  DuePlace.reserved: 'محجوز لدفعة',
  DuePlace.held: 'قيد التحقق',
};

/// شحنات خانة واحدة من الرصيد
class PlaceScreen extends ConsumerWidget {
  const PlaceScreen(this.place, {super.key});
  final DuePlace place;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(walletHiddenProvider)) return HiddenWallet(onBack: () => context.go('/money'));
    final DueFilter lines = (payoutId: null, place: place, kind: null);
    final amount = switch (ref.watch(ownMoneyProvider).value) {
      OwnMoney(:final waiting) when place == DuePlace.waiting => waiting,
      OwnMoney(:final reserved) when place == DuePlace.reserved => reserved,
      OwnMoney(:final held) when place == DuePlace.held => held,
      _ => null,
    };
    return AppScreen(
      actions: const [WalletVisibility()],
      title: placeTitles[place] ?? 'مالي',
      subtitle: place == DuePlace.waiting ? 'سُلّمت، ويصل نقدها إلى الفرع' : null,
      below: amount == null ? null : HeroAmount(amount),
      onBack: () => context.go('/money'),
      onRefresh: () {
        ref.invalidate(ownMoneyProvider);
        return ref.refresh(duesProvider(lines).future);
      },
      children: [DueRows(lines, mark: place == DuePlace.waiting ? Tone.warn : Tone.neutral)],
    );
  }
}
