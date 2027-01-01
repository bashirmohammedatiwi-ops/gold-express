import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'handovers/handover_data.dart';
import 'help/help_data.dart';
import 'home/needs.dart';
import 'session/me.dart';
import 'shipments/known_customers.dart';
import 'shipments/shipment_data.dart';
import 'shop/shop_data.dart';

/// الشاشات الأولى بترتيبها في الموجّه. كل موظف يرى ما في عمله منها
enum Section {
  home('/home', AppTab(LucideIcons.house, 'الرئيسية')),
  orders('/orders', AppTab(LucideIcons.package, 'الطلبات')),
  // معيّن في وسط التنقل، لا قسم بينها
  add('/new', AppTab(LucideIcons.plus, 'طلب جديد')),
  hand('/hand', AppTab(LucideIcons.bike, 'للمندوب')),
  money('/money', AppTab(LucideIcons.wallet, 'المال')),
  more('/more', AppTab(LucideIcons.menu, 'المزيد')),
  // تُفتح من «المزيد»
  help('/help', AppTab(LucideIcons.lifeBuoy, 'المساعدة')),
  account('/account', AppTab(LucideIcons.circleUserRound, 'حسابي'));

  const Section(this.path, this.tab);
  final String path;
  final AppTab tab;

  bool isFor(MemberNow now) => switch (this) {
    home => now.job == MemberJob.owner || now.job == MemberJob.storeManager,
    orders => now.can(MemberPower.shipmentsRead),
    // المتوقف تكمل طلباته الجارية، ولا تُقبل منه جديدة
    add => now.can(MemberPower.shipmentsCreate) && now.isMerchantActive,
    // قبل موافقة الإدارة رئيسيته تقول ما بقي عليه، ولا مندوب ولا مال بعد
    hand => now.can(MemberPower.shipmentsHandover) && !now.isActivating,
    money => now.can(MemberPower.moneyUse),
    more || account => true,
    help => now.usesHelp,
  };

  /// ما في الأسفل. من له رئيسية يفتح «المزيد» من رأسها، فلا تضيق الأقسام
  bool isTabFor(MemberNow now) =>
      isFor(now) &&
      switch (this) {
        home || orders || hand || money => true,
        more => !home.isFor(now),
        add || help || account => false,
      };

  /// ما يبدأ به يومه
  static Section firstFor(MemberNow now) => switch (now.job) {
    MemberJob.orderEntry when add.isFor(now) => add,
    MemberJob.packing when hand.isFor(now) => hand,
    MemberJob.accountant when money.isFor(now) => money,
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
    if (mayAdd) {
      ref
        ..listen(knownCustomersProvider, (_, _) {})
        ..listen(areasProvider, (_, _) {})
        ..listen(ownGoodsProvider, (_, _) {});
      if (now.can(MemberPower.feeRead)) ref.listen(keptFeesProvider, (_, _) {});
    }
    // ما تعذر جلبه قبل أن يجيب السيرفر يُجلب الآن، لا بعد دقيقة
    ref.listen(serverAnsweredProvider, (_, _) {
      refreshReadyShipments(ref);
      refreshNeeds(ref);
    });
    final opened = Section.values[shell.currentIndex];
    final first = Section.firstFor(now);
    final sections = [
      for (final section in Section.values)
        if (section.isTabFor(now)) section,
    ];
    // «المساعدة» و«حسابي» فُتحتا من «المزيد»، ويرجع إليها
    final isInMore = opened == Section.help || opened == Section.account;
    // من يبدأ يومه بالإضافة يتنقل منها، ومن فتحها من غيرها يعمل فيها ثم يرجع
    final isAdding = opened == Section.add && first != Section.add;
    return TabbedScreens(
      onBack: opened == first
          ? null
          : () => shell.goBranch((isInMore ? Section.more : first).index),
      bar: isAdding || sections.length + (mayAdd ? 1 : 0) < 2
          ? null
          : AppTabBar(
              tabs: [for (final section in sections) _tabOf(section, ref)],
              shown: switch (opened) {
                Section.add => -1,
                _ when isInMore || opened == Section.more => sections.indexOf(Section.more),
                _ => max(0, sections.indexOf(opened)),
              },
              middle: mayAdd
                  ? BarDiamond(
                      Section.add.tab.icon,
                      Section.add.tab.label,
                      isNamed: true,
                      onTap: () => shell.goBranch(Section.add.index),
                    )
                  : null,
              onOpen: (index) => shell.goBranch(sections[index].index),
            ),
      child: shell,
    );
  }

  /// على «للمندوب» عدد ما ينتظره عنده، فلا ينسى طلباً لم يُرسل
  AppTab _tabOf(Section section, WidgetRef ref) {
    if (section != Section.hand) return section.tab;
    final places = ref.watch(handoverWorkProvider).value?.places ?? const <OwnPickupPlace>[];
    return AppTab(
      section.tab.icon,
      section.tab.label,
      waiting: places.fold(0, (sum, place) => sum + place.ready),
    );
  }
}
