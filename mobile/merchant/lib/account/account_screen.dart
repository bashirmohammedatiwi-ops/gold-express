import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../session/place_screen.dart';
import '../session/sign_out.dart';
import '../shop/phone_messages.dart';
import '../tabs.dart';
import '../team/work_text.dart';

/// حسابي: من أنا، وأين أعمل، وما أستطيع. وأعمال الحساب كلها في «المزيد»
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider).value;
    if (me == null) return const SizedBox.shrink();
    final now = ref.watch(nowProvider);
    final from = ref.watch(codeSourceProvider).value;
    final isAtBranch = from == CodeSource.app || from == CodeSource.password;
    final hasOtherPlaces = me.places.length + me.invites.length > 1;
    final movesPhone = now.can(MemberPower.accountOwn) && !isAtBranch;
    return AppScreen(
      title: now.fullName,
      subtitle: now.job == MemberJob.owner
          ? now.job.label
          : '${now.job.label} عند ${now.merchantName}',
      onBack: () => context.go(Section.more.path),
      children: [
        AppCard.rows([
          LineRow(
            label: 'هاتفك',
            title: formatPhone(me.phone),
            note: movesPhone
                ? 'انقل حسابك إلى رقم آخر'
                : now.job == MemberJob.owner && isAtBranch
                ? 'يُنقل إلى رقم آخر في فرعك، ومعك هويتك'
                : null,
            mark: const DiamondIcon(LucideIcons.smartphone),
            onTap: movesPhone ? () => context.go('/account/phone') : null,
          ),
          LineRow(
            title: 'غيّر كلمة السر',
            note: 'وتخرج من أجهزتك الأخرى',
            mark: const DiamondIcon(LucideIcons.keyRound),
            onTap: () => context.go('/account/password'),
          ),
          if (now.job != MemberJob.owner)
            LineRow(
              label: 'متاجرك',
              title: storesText(now.allStores, now.stores),
              mark: const DiamondIcon(LucideIcons.store),
            ),
          if (hasOtherPlaces)
            LineRow(
              title: 'بدّل مكان العمل',
              note: 'لك أكثر من مكان',
              mark: const DiamondIcon(LucideIcons.arrowLeftRight),
              onTap: () => showSheet<void>(
                context,
                title: 'أين تعمل الآن؟',
                // النافذة فوق التبويبات. إغلاق ملاح شاشة الحساب يُسقط آخر صفحة فيه.
                child: Builder(
                  builder: (sheetContext) => Places(
                    onChosen: () {
                      if (ModalRoute.of(sheetContext)?.isCurrent == true) {
                        Navigator.of(sheetContext).pop();
                      }
                    },
                  ),
                ),
              ),
            ),
        ]),
        if (now.can(MemberPower.accountOwn)) const PhoneMessages(),
        if (now.isActivating)
          const Notice(
            'سحب المال وموظفوك وقواعد متجرك تُفتح بعد أن نتصل بك ونوافق.',
            tone: Tone.warn,
          ),
        if (!now.isMerchantActive)
          const Notice('حسابك متوقف الآن، فلا تُقبل طلبات جديدة.', tone: Tone.bad),
        if (now.job != MemberJob.owner) CanAndCannot(can: now.canText, cannot: now.cannotText),
        const SignOutButton(),
      ],
    );
  }
}
