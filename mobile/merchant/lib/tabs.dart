import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'business/tools.dart';
import 'help/help_data.dart';
import 'session/me.dart';
import 'shipments/known_customers.dart';

/// الشاشات الأولى بترتيبها في الموجّه. كل موظف يرى ما في عمله منها
enum Section {
  home('/home', AppTab(LucideIcons.house, 'الرئيسية')),
  work('/work', AppTab(LucideIcons.packageCheck, 'عملي')),
  orders('/orders', AppTab(LucideIcons.package, 'شحناتي')),
  // معيّن في وسط التنقل، لا قسم بينها
  add('/new', AppTab(LucideIcons.plus, 'شحنة جديدة')),
  money('/money', AppTab(LucideIcons.wallet, 'مالي')),
  help('/help', AppTab(LucideIcons.lifeBuoy, 'المساعدة')),
  account('/account', AppTab(LucideIcons.circleUserRound, 'حسابي'));

  const Section(this.path, this.tab);
  final String path;
  final AppTab tab;

  bool isFor(MemberNow now) => switch (this) {
    home => now.job == MemberJob.owner || now.job == MemberJob.storeManager,
    // عند صاحب الحساب والمدير تظهر أعمالها في الرئيسية
    work => now.can(MemberPower.shipmentsHandover) && !home.isFor(now),
    orders => now.can(MemberPower.shipmentsRead),
    // المتوقف تكمل شحناته الجارية، ولا تُقبل منه جديدة
    add => now.can(MemberPower.shipmentsCreate) && now.isMerchantActive,
    money => now.can(MemberPower.moneyUse),
    help => now.usesHelp,
    // من له رئيسية يفتحه من رأسها، فلا تضيق الأقسام
    account => !home.isFor(now),
  };

  /// ما يبدأ به يومه
  static Section firstFor(MemberNow now) => switch (now.job) {
    MemberJob.orderEntry when add.isFor(now) => add,
    _ => values.firstWhere((section) => section.isFor(now)),
  };
}

class Tabs extends ConsumerWidget {
  const Tabs(this.shell, {super.key});
  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    // تُقرأ قبل أن ينقطع الإنترنت، لا حين يُحتاج إليها
    final mayAdd = Section.add.isFor(now);
    if (mayAdd) ref.listen(knownCustomersProvider, (_, _) {});
    final opened = Section.values[shell.currentIndex];
    final first = Section.firstFor(now);
    if (Section.home.isFor(now) && MerchantTool.scan.available(now)) {
      return TabbedScreens(
        onBack: opened == first ? null : () => shell.goBranch(first.index),
        bar: opened == Section.add || opened == Section.orders
            ? null
            : _storeBar(context, ref, now, opened),
        child: shell,
      );
    }
    final sections = [
      for (final section in Section.values)
        if (section.isFor(now) && section != Section.add) section,
    ];
    // من يبدأ يومه بها يتنقل منها، ومن فتحها من رئيسيته يعمل فيها ثم يرجع
    final isAdding = opened == Section.add && first != Section.add;
    return TabbedScreens(
      onBack: opened == first ? null : () => shell.goBranch(first.index),
      bar: isAdding || sections.length + (mayAdd ? 1 : 0) < 2
          ? null
          : AppTabBar(
              tabs: [for (final section in sections) section.tab],
              // حسابه المفتوح من الرئيسية يبقى تحتها
              shown: opened == Section.add ? -1 : max(0, sections.indexOf(opened)),
              middle: mayAdd
                  ? BarDiamond(
                      Section.add.tab.icon,
                      Section.add.tab.label,
                      onTap: () => shell.goBranch(Section.add.index),
                    )
                  : null,
              onOpen: (index) => shell.goBranch(sections[index].index),
            ),
      child: shell,
    );
  }

  /// المسح والتقرير يُفتحان فوق المكان الحالي. يعود التاجر لنفس القائمة والفلاتر.
  AppTabBar _storeBar(BuildContext context, WidgetRef ref, MemberNow now, Section opened) {
    final wallet = Section.money.isFor(now);
    final second = wallet ? Section.money : Section.orders;
    const report = MerchantTool.report;
    final destinations = [Section.home, second, null, Section.account];
    return AppTabBar(
      tabs: [
        Section.home.tab,
        wallet ? const AppTab(LucideIcons.wallet, 'المحفظة') : Section.orders.tab,
        AppTab(report.icon, report.label),
        Section.account.tab,
      ],
      shown: destinations.indexOf(opened),
      middle: BarDiamond(
        MerchantTool.scan.icon,
        MerchantTool.scan.label,
        onTap: () => MerchantTool.scan.open(context, ref),
      ),
      onOpen: (index) {
        final destination = destinations[index];
        if (destination == null) {
          report.open(context, ref);
        } else {
          shell.goBranch(destination.index);
        }
      },
    );
  }
}
