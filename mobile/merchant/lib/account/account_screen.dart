import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../notices/notice_bell.dart';
import '../business/tools.dart';
import '../session/me.dart';
import '../session/place_screen.dart';
import '../session/sign_out.dart';
import '../tabs.dart';
import '../team/work_text.dart';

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
    final movesPhone = now.can(MemberPower.accountOwn) && !isFromApp;
    final sections = [
      if (now.can(MemberPower.teamManage))
        ChoiceTile(
          'فريقي',
          note: 'لكل موظف عمله',
          icon: LucideIcons.users,
          onTap: () => context.go('/account/team'),
        ),
      if (now.can(MemberPower.accountOwn)) ...[
        ChoiceTile(
          'قواعد متجري',
          note: 'السعر، والفتح، ومن يستلم مالك',
          icon: LucideIcons.slidersHorizontal,
          onTap: () => context.go('/account/rules'),
        ),
        ChoiceTile(
          'ربط متجرك',
          note: 'يرسل شحناته وحده',
          icon: LucideIcons.plug,
          onTap: () => context.go('/account/link'),
        ),
      ],
      if (now.can(MemberPower.shipmentsHandover))
        ChoiceTile(
          'الاستلام والتسليم',
          note: 'ما أخذه المندوب، ورواجعك',
          icon: LucideIcons.history,
          onTap: () => context.push('/handovers'),
        ),
    ];
    return AppScreen(
      title: now.fullName,
      actions: [
        if (MerchantTool.values.any((t) => t.available(now)))
          HeaderAction(
            LucideIcons.layoutGrid,
            'أدوات المتجر',
            () => openTools(context, ref, customize: Section.home.isFor(now)),
          ),
        const NoticeBell(),
      ],
      subtitle: now.job == MemberJob.owner
          ? now.job.label
          : '${now.job.label} عند ${now.merchantName}',
      onBack: Section.home.isFor(now) ? () => context.go(Section.home.path) : null,
      children: [
        if (sections.isNotEmpty) TileGrid(sections),
        AppCard.rows([
          LineRow(
            label: 'هاتفك',
            title: formatPhone(me.phone),
            note: movesPhone
                ? 'انقل حسابك إلى رقم آخر'
                : now.job == MemberJob.owner && isFromApp
                ? 'يُنقل إلى رقم آخر في فرعك، ومعك هويتك'
                : null,
            mark: const DiamondIcon(LucideIcons.smartphone),
            onTap: movesPhone ? () => context.go('/account/phone') : null,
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
