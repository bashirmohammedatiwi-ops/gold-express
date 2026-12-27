import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'help/help_data.dart';
import 'session/me.dart';
import 'shipments/known_customers.dart';

/// الشاشات الأولى بترتيبها في الموجّه. كل موظف يرى ما في عمله منها
enum Section {
  home('/home', AppTab(LucideIcons.house, 'الرئيسية')),
  work('/work', AppTab(LucideIcons.packageCheck, 'عملي')),
  orders('/orders', AppTab(LucideIcons.package, 'شحناتي')),
  add('/new', AppTab(LucideIcons.circlePlus, 'جديدة')),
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
    add => now.can(MemberPower.shipmentsCreate),
    money => now.can(MemberPower.moneyUse),
    help => now.usesHelp,
    // من له رئيسية يفتحه من رأسها، فلا تضيق الأقسام
    account => !home.isFor(now),
  };

  /// ما يبدأ به يومه
  static Section firstFor(MemberNow now) => switch (now.job) {
    MemberJob.orderEntry => add,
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
    if (Section.add.isFor(now)) ref.listen(knownCustomersProvider, (_, _) {});
    final sections = Section.values.where((section) => section.isFor(now)).toList();
    return TabbedScreens(
      bar: sections.length < 2
          ? null
          : AppTabBar(
              tabs: [for (final section in sections) section.tab],
              // حسابه المفتوح من الرئيسية يبقى تحتها
              shown: max(0, sections.indexOf(Section.values[shell.currentIndex])),
              onOpen: (index) => shell.goBranch(sections[index].index),
            ),
      child: shell,
    );
  }
}
