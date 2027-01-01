import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../business/tools.dart';
import '../notices/notice_bell.dart';
import '../session/me.dart';
import '../tabs.dart';

/// كل ما ليس عمل كل ساعة، في ثلاث مجموعات بأسمائها. لا يُبحث عن شيء خلف أيقونة
class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final owns = now.can(MemberPower.accountOwn);
    return AppScreen(
      title: Section.more.tab.label,
      subtitle: now.merchantName,
      onBack: Section.firstFor(now) == Section.more || !Section.home.isFor(now)
          ? null
          : () => context.go(Section.home.path),
      actions: const [NoticeBell()],
      children: [
        _Group('عملك', [
          for (final tool in MerchantTool.values)
            if (tool != MerchantTool.help && tool.available(now))
              LineRow(
                title: tool.label,
                mark: DiamondIcon(tool.icon),
                onTap: () => tool.open(context),
              ),
        ]),
        _Group('حسابك', [
          if (now.can(MemberPower.shipmentsCreate) && !now.isActivating)
            LineRow(
              title: 'بضاعتي',
              note: 'تحفظها بثمنها، وتختارها في الطلب',
              mark: const DiamondIcon(LucideIcons.tag),
              onTap: () => context.go('/more/goods'),
            ),
          if (owns)
            LineRow(
              title: 'متاجري',
              note: 'اسم كل متجر وعنوانه',
              mark: const DiamondIcon(LucideIcons.store),
              onTap: () => context.go('/more/stores'),
            ),
          if (now.can(MemberPower.teamManage))
            LineRow(
              title: 'موظفوك',
              note: 'لكل موظف عمله وما يراه',
              mark: const DiamondIcon(LucideIcons.users),
              onTap: () => context.go('/account/team'),
            ),
          if (owns) ...[
            LineRow(
              title: 'قواعد متجرك',
              note: 'السعر الأقل، وفتح الطلب، ومن يستلم مالك',
              mark: const DiamondIcon(LucideIcons.slidersHorizontal),
              onTap: () => context.go('/account/rules'),
            ),
            LineRow(
              title: 'ربط متجرك',
              note: 'موقعك يرسل الطلبات وحده',
              mark: const DiamondIcon(LucideIcons.plug),
              onTap: () => context.go('/account/link'),
            ),
          ],
          LineRow(
            title: 'بيانات حسابك',
            note: 'هاتفك، ومكان عملك، والخروج',
            mark: const DiamondIcon(LucideIcons.circleUserRound),
            onTap: () => context.go(Section.account.path),
          ),
          if (Section.home.isFor(now) && mayChooseShortcuts(now))
            LineRow(
              title: 'اختصارات الرئيسية',
              mark: const DiamondIcon(LucideIcons.layoutGrid),
              onTap: () => chooseShortcuts(context, ref),
            ),
        ]),
        if (Section.help.isFor(now))
          _Group('نساعدك', [
            LineRow(
              title: 'المساعدة',
              note: 'سؤال أو مشكلة في طلب، ورقم فرعك',
              mark: const DiamondIcon(LucideIcons.headset),
              onTap: () => context.go(Section.help.path),
            ),
          ]),
      ],
    );
  }
}

class _Group extends StatelessWidget {
  const _Group(this.title, this.rows);
  final String title;
  final List<Widget> rows;

  @override
  Widget build(BuildContext context) => rows.isEmpty
      ? const SizedBox.shrink()
      : Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [SectionTitle(title), AppCard.rows(rows)],
        );
}
