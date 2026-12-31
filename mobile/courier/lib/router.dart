import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'account/account_screen.dart';
import 'account/manifest_screen.dart';
import 'account/manifests_screen.dart';
import 'account/me_screen.dart';
import 'account/objection_screen.dart';
import 'closing/closing_screen.dart';
import 'closing/not_found_screen.dart';
import 'closing/scan_screen.dart';
import 'day/day_bars.dart';
import 'day/day_screen.dart';
import 'day/delivered_moment.dart';
import 'day/road_screen.dart';
import 'day/work_day.dart';
import 'help/help_screen.dart';
import 'help/lost_cash_screen.dart';
import 'help/lost_parcel_screen.dart';
import 'help/take_screen.dart';
import 'help/urgent_screen.dart';
import 'merchants/aside_screen.dart';
import 'merchants/count_screen.dart';
import 'merchants/first_label_screen.dart';
import 'merchants/merchants_screen.dart';
import 'merchants/pickup_miss_screen.dart';
import 'merchants/pickup_screen.dart';
import 'notices/notices_screen.dart';
import 'scan/scan_any_screen.dart';
import 'session/gate.dart';
import 'stop/amount_screen.dart';
import 'stop/back_screen.dart';
import 'stop/different_screen.dart';
import 'stop/fail_group.dart';
import 'stop/fail_reason_screen.dart';
import 'stop/fail_screen.dart';
import 'stop/flaw_screen.dart';
import 'stop/stop_screen.dart';
import 'team/give_screen.dart';
import 'team/team_screen.dart';

/// الأقسام أسفل الشاشة، بترتيبها. زر المسح بين الثاني والثالث
List<AppTab> _tabs(int errands) => [
  const AppTab(LucideIcons.route, 'دربي'),
  AppTab(LucideIcons.store, 'التجار', waiting: errands),
  const AppTab(LucideIcons.wallet, 'نقدي'),
  const AppTab(LucideIcons.lifeBuoy, 'المساعدة'),
];

/// كل الشاشات خلف البوابة، وفوقها كلها ما ينتظر «تراجع»
final routerProvider = Provider<GoRouter>((ref) {
  final behindGate = GlobalKey<NavigatorState>();
  GoRoute over(String path, Widget screen) =>
      GoRoute(path: path, parentNavigatorKey: behindGate, builder: (context, state) => screen);
  final router = GoRouter(
    initialLocation: '/day',
    routes: [
      ShellRoute(
        navigatorKey: behindGate,
        builder: (context, state, child) => Gate(
          child: DayBars(child: DeliveredOver(child: child)),
        ),
        routes: [
          StatefulShellRoute.indexedStack(
            parentNavigatorKey: behindGate,
            builder: (context, state, shell) => _Tabbed(shell),
            branches: [
              StatefulShellBranch(routes: [_day(over: behindGate)]),
              StatefulShellBranch(routes: [_merchants(over: behindGate)]),
              StatefulShellBranch(
                routes: [
                  GoRoute(
                    path: '/account',
                    builder: (context, state) => const AccountScreen(),
                    routes: [
                      GoRoute(
                        path: 'me',
                        parentNavigatorKey: behindGate,
                        builder: (context, state) => const MeScreen(),
                        routes: [
                          over('manifests', const ManifestsScreen()),
                          GoRoute(
                            path: 'manifests/:id',
                            parentNavigatorKey: behindGate,
                            builder: (context, state) => ManifestScreen(_idIn(state)),
                          ),
                        ],
                      ),
                      over('team', const TeamScreen()),
                      over('team/take', const TakeScreen(back: '/account/team')),
                      GoRoute(
                        path: 'team/give/:courierId',
                        parentNavigatorKey: behindGate,
                        builder: (context, state) => GiveScreen(state.pathParameters['courierId']!),
                      ),
                      GoRoute(
                        path: 'objection/:id',
                        parentNavigatorKey: behindGate,
                        builder: (context, state) => ObjectionScreen(_idIn(state)),
                      ),
                    ],
                  ),
                ],
              ),
              StatefulShellBranch(
                routes: [
                  GoRoute(
                    path: '/help',
                    builder: (context, state) => const HelpScreen(),
                    routes: [
                      over(CourierReportKind.danger.code, const DangerScreen()),
                      over(CourierReportKind.lost.code, const LostParcelScreen()),
                      over(CourierReportKind.cash.code, const LostCashScreen()),
                      over(CourierReportKind.vehicle.code, const BrokenVehicleScreen()),
                      over('take', const TakeScreen()),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    ],
  );
  ref.onDispose(router.dispose);
  return router;
});

class _Tabbed extends ConsumerWidget {
  const _Tabbed(this.shell);
  final StatefulNavigationShell shell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final errands = ref.watch(workDayProvider.select((day) => day?.server.errands));
    return TabbedScreens(
      onBack: shell.currentIndex == 0 ? null : () => shell.goBranch(0),
      bar: AppTabBar(
        tabs: _tabs(errands == null ? 0 : errands.pickups.length + errands.counts.length),
        shown: shell.currentIndex,
        middle: BarDiamond(
          LucideIcons.scanBarcode,
          'امسح أي ملصق',
          onTap: () => context.go('/day/scan'),
        ),
        // القسم المفتوح نفسه يعود إلى أوله
        onOpen: (index) => shell.goBranch(index, initialLocation: index == shell.currentIndex),
      ),
      child: shell,
    );
  }
}

GoRoute _merchants({required GlobalKey<NavigatorState> over}) {
  GoRoute step(String path, Widget Function(GoRouterState state) screen) =>
      GoRoute(path: path, parentNavigatorKey: over, builder: (context, state) => screen(state));
  return GoRoute(
    path: '/merchants',
    builder: (context, state) => const MerchantsScreen(),
    routes: [
      step('label', (_) => const FirstLabelScreen()),
      step('pickups/:id', (state) => PickupScreen(_idIn(state))),
      step('pickups/:id/miss', (state) => PickupMissScreen(_idIn(state))),
      step('counts/:id', (state) => CountScreen(_idIn(state))),
      // ليست تحت شاشة العد، فلا تبقى الكاميرا تقرأ خلفها
      step(
        'counts/:id/:number',
        (state) => AsideScreen(_idIn(state), state.pathParameters['number']!),
      ),
    ],
  );
}

int _idIn(GoRouterState state) => int.parse(state.pathParameters['id']!);

/// دربه. ما يُكتب فيه ويُسجل يغطي التنقل، وما يُختار منه يبقى التنقل تحته
GoRoute _day({required GlobalKey<NavigatorState> over}) {
  GoRoute aboutDay(String path, Widget screen, {List<RouteBase> routes = const []}) => GoRoute(
    path: path,
    parentNavigatorKey: over,
    builder: (context, state) => screen,
    routes: routes,
  );
  GoRoute aboutStop(String path, Widget Function(String number) screen, {bool isOver = true}) =>
      GoRoute(
        path: path,
        parentNavigatorKey: isOver ? over : null,
        builder: (context, state) => screen(state.pathParameters['number']!),
      );
  return GoRoute(
    path: '/day',
    builder: (context, state) => const DayScreen(),
    routes: [
      aboutDay('road', const RoadScreen()),
      aboutDay('notices', const NoticesScreen()),
      // فوق الدرب ولو فُتحا من قسم آخر، فزر الرجوع في الهاتف يرجع إليه ولا يُخرج من التطبيق
      aboutDay('scan', const ScanAnyScreen()),
      aboutDay(
        'closing',
        const ClosingScreen(),
        routes: [aboutDay('scan', const ScanScreen()), aboutDay('lost', const NotFoundScreen())],
      ),
      GoRoute(
        path: ':number',
        // كل زبون شاشة جديدة، فلا تنتقل إليها ضغطة الذي قبله
        pageBuilder: (context, state) {
          final number = state.pathParameters['number']!;
          return NoTransitionPage(key: ValueKey(number), child: StopScreen(number));
        },
        routes: [
          aboutStop('fail', FailScreen.new, isOver: false),
          for (final group in FailGroup.values)
            aboutStop('fail/${group.path}', (number) => FailReasonScreen(number, group)),
          aboutStop('different', DifferentScreen.new, isOver: false),
          aboutStop('amount', AmountScreen.new),
          for (final kind in const [AmountKind.partial, AmountKind.swap])
            aboutStop(kind.code, (number) => BackScreen(number, kind)),
          aboutStop('flaw', FlawScreen.new),
        ],
      ),
    ],
  );
}
