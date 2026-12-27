import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../session/place_screen.dart';
import '../session/sign_out.dart';
import '../tabs.dart';
import '../team/work_text.dart';
import 'new_phone_sheet.dart';

/// حسابي: من أنا، وما أستطيع، وفريقي
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider).value;
    if (me == null) return const SizedBox.shrink();
    final now = ref.watch(nowProvider);
    final isFromApp = ref.watch(codeSourceProvider).value == CodeSource.app;
    final hasOtherPlaces = me.places.length + me.invites.length > 1;
    return AppScreen(
      title: now.fullName,
      subtitle: now.job == MemberJob.owner
          ? now.job.label
          : '${now.job.label} عند ${now.merchantName}',
      onBack: Section.home.isFor(now) ? () => context.go(Section.home.path) : null,
      children: [
        AppCard.rows([
          if (now.can(MemberPower.accountOwn) && !isFromApp)
            LineRow(
              label: 'هاتفك',
              title: formatPhone(me.phone),
              note: 'انقل حسابك إلى رقم آخر',
              onTap: () =>
                  showSheet<void>(context, title: 'رقم جديد لحسابك', child: const NewPhoneSheet()),
            )
          else
            LineRow(
              label: 'هاتفك',
              title: formatPhone(me.phone),
              note: now.job == MemberJob.owner && isFromApp
                  ? 'يُنقل إلى رقم آخر في فرعك، ومعك هويتك'
                  : null,
            ),
          if (now.job != MemberJob.owner)
            LineRow(label: 'متاجرك', title: storesText(now.allStores, now.stores)),
          if (now.can(MemberPower.teamManage))
            LineRow(
              title: 'فريقي',
              note: 'أضف موظفيك، ولكل واحد عمله',
              mark: const Icon(LucideIcons.users),
              onTap: () => context.go('/account/team'),
            ),
          if (now.can(MemberPower.accountOwn))
            LineRow(
              title: 'قواعد متجري',
              note: 'السعر، والفتح، ومن يستلم مالك',
              mark: const Icon(LucideIcons.listChecks),
              onTap: () => context.go('/account/rules'),
            ),
          if (now.can(MemberPower.accountOwn))
            LineRow(
              title: 'الربط مع أنظمتك',
              note: 'متجرك الإلكتروني يرسل الشحنات وحده',
              mark: const Icon(LucideIcons.plug),
              onTap: () => context.go('/account/link'),
            ),
          if (now.can(MemberPower.shipmentsHandover))
            LineRow(
              title: 'الاستلام والتسليم',
              note: 'ما أخذه المندوب، والرواجع التي وصلتك',
              mark: const Icon(LucideIcons.history),
              onTap: () => context.push('/handovers'),
            ),
          if (hasOtherPlaces)
            LineRow(
              title: 'بدّل مكان العمل',
              note: 'لك أكثر من مكان',
              mark: const Icon(LucideIcons.store),
              onTap: () => showSheet<void>(
                context,
                title: 'أين تعمل الآن؟',
                child: Places(onChosen: () => Navigator.pop(context)),
              ),
            ),
        ]),
        if (now.isActivating)
          const Notice(
            'سحب المال وفريقك وقواعد متجرك تُفتح بعد أن نتصل بك ونوافق.',
            tone: Tone.warn,
          ),
        if (!now.isMerchantActive)
          const Notice('حساب التاجر متوقف الآن، فلا تُقبل شحنات جديدة.', tone: Tone.bad),
        if (now.job != MemberJob.owner) CanAndCannot(can: now.canText, cannot: now.cannotText),
        const SignOutButton(),
      ],
    );
  }
}
