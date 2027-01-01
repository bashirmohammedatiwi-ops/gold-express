import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'due_rows.dart';
import 'hero_amount.dart';
import 'money_data.dart';
import 'wallet_privacy.dart';

/// أسماء ما يُفتح من أرقام «المال»، وماذا يعني كل منها
const placeTitles = {
  DuePlace.available: ('جاهز لك الآن', 'وصل نقدها إلى الفرع'),
  DuePlace.waiting: ('عند المندوبين', 'وصلت لزبائنك، ويصل نقدها إلى الفرع'),
  DuePlace.reserved: ('في كشف لم يُدفع بعد', 'محجوز لطلبك'),
  DuePlace.held: ('نتحقق منه', 'فيه مشكلة مفتوحة، أو رصيد قديم لم يُؤكد'),
};

/// طلبات رقم واحد من أرقام «المال»
class PlaceScreen extends ConsumerWidget {
  const PlaceScreen(this.place, {super.key});
  final DuePlace place;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (ref.watch(walletHiddenProvider)) return HiddenWallet(onBack: () => context.go('/money'));
    final DueFilter lines = (payoutId: null, place: place, kind: null);
    final amount = switch (ref.watch(ownMoneyProvider).value) {
      // الجاهز إن كان سالباً يرد من الخادم في خانة «عليه» وحدها.
      OwnMoney(:final available, :final owes) when place == DuePlace.available => available - owes,
      OwnMoney(:final waiting) when place == DuePlace.waiting => waiting,
      OwnMoney(:final reserved) when place == DuePlace.reserved => reserved,
      OwnMoney(:final held) when place == DuePlace.held => held,
      _ => null,
    };
    final isDebt = amount != null && amount < 0;
    return AppScreen(
      actions: const [WalletVisibility()],
      title: isDebt ? 'عليك' : placeTitles[place]?.$1 ?? 'المال',
      subtitle: isDebt ? 'نخصمه من أول مال يصل' : placeTitles[place]?.$2,
      scrollBelow: amount != null,
      below: amount == null
          ? null
          : HeroAmount(amount, label: isDebt ? 'الباقي عليك' : 'الصافي لك'),
      onBack: () => context.go('/money'),
      onRefresh: () {
        ref.invalidate(ownMoneyProvider);
        return ref.refresh(duesProvider(lines).future);
      },
      children: [
        if (place == DuePlace.available)
          const Text(
            'ما بالناقص ننقصه من مالك. وما استلمته من قبل تجده في كشوفك.',
            style: Texts.small,
          ),
        DueRows(lines, mark: place == DuePlace.waiting ? Tone.warn : Tone.neutral),
      ],
    );
  }
}
