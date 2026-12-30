import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';

/// اختيار مؤقت لهذه العضوية. لا يُحفظ على الهاتف ولا ينتقل إلى مكان العمل التالي.
final walletHiddenProvider = NotifierProvider<WalletPrivacy, bool>(WalletPrivacy.new);

class WalletPrivacy extends Notifier<bool> {
  @override
  bool build() {
    ref.watch(workplaceProvider);
    return false;
  }

  void toggle() => state = !state;
}

class WalletVisibility extends ConsumerWidget {
  const WalletVisibility({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final hidden = ref.watch(walletHiddenProvider);
    return HeaderAction(
      hidden ? LucideIcons.eye : LucideIcons.eyeOff,
      hidden ? 'إظهار المبالغ' : 'إخفاء المبالغ',
      () {
        FocusScope.of(context).unfocus();
        ref.read(walletHiddenProvider.notifier).toggle();
      },
    );
  }
}

/// يحل محل الشاشة كلها حتى لا تُقرأ المبالغ من زر السحب أو أسماء الكشوف أو قارئ الشاشة.
class HiddenWallet extends StatelessWidget {
  const HiddenWallet({super.key, this.onBack});
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'المحفظة',
    onBack: onBack,
    actions: const [WalletVisibility()],
    children: [
      AppCard(
        children: [
          const Center(child: DiamondIcon(LucideIcons.eyeOff)),
          const Text('المبالغ مخفية', textAlign: TextAlign.center, style: Texts.title),
          Text(
            'اضغط رمز العين لإظهار الرصيد والكشوف من جديد.',
            textAlign: TextAlign.center,
            style: Texts.body.copyWith(color: context.palette.muted),
          ),
        ],
      ),
    ],
  );
}
