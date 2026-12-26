import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'account/account_screen.dart';
import 'closing/closing_screen.dart';
import 'closing/scan_screen.dart';
import 'day/day_bars.dart';
import 'day/day_screen.dart';
import 'help/help_screen.dart';
import 'help/take_screen.dart';
import 'merchants/count_screen.dart';
import 'merchants/first_label_screen.dart';
import 'merchants/merchants_screen.dart';
import 'merchants/pickup_screen.dart';
import 'session/gate.dart';
import 'stop/amount_screen.dart';
import 'stop/back_screen.dart';
import 'stop/different_screen.dart';
import 'stop/fail_screen.dart';
import 'stop/flaw_screen.dart';
import 'stop/stop_screen.dart';

/// الأقسام أسفل الشاشة، بترتيبها
const _tabs = [
  AppTab(LucideIcons.listOrdered, 'التوصيل'),
  AppTab(LucideIcons.moon, 'إقفال اليوم'),
  AppTab(LucideIcons.circleUserRound, 'حسابي'),
  AppTab(LucideIcons.lifeBuoy, 'المساعدة'),
];

/// كل الشاشات خلف البوابة، وفوقها كلها ما ينتظر «تراجع»
final routerProvider = Provider<GoRouter>((ref) {
  final behindGate = GlobalKey<NavigatorState>();
  final router = GoRouter(
    initialLocation: '/day',
    routes: [
      ShellRoute(
        navigatorKey: behindGate,
        builder: (context, state, child) => Gate(child: DayBars(child: child)),
        routes: [
          _merchants,
          StatefulShellRoute.indexedStack(
            parentNavigatorKey: behindGate,
            builder: (context, state, shell) => Column(
              children: [
                Expanded(child: shell),
                AppTabBar(tabs: _tabs, shown: shell.currentIndex, onOpen: shell.goBranch),
              ],
            ),
            branches: [
              StatefulShellBranch(routes: [_day(over: behindGate)]),
              StatefulShellBranch(
                routes: [
                  GoRoute(
                    path: '/closing',
                    builder: (context, state) => const ClosingScreen(),
                    routes: [
                      GoRoute(
                        path: 'scan',
                        parentNavigatorKey: behindGate,
                        builder: (context, state) => const ScanScreen(),
                      ),
                    ],
                  ),
                ],
              ),
              StatefulShellBranch(
                routes: [
                  GoRoute(path: '/account', builder: (context, state) => const AccountScreen()),
                ],
              ),
              StatefulShellBranch(
                routes: [
                  GoRoute(
                    path: '/help',
                    builder: (context, state) => const HelpScreen(),
                    routes: [
                      GoRoute(
                        path: 'take',
                        parentNavigatorKey: behindGate,
                        builder: (context, state) => const TakeScreen(),
                      ),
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

final _merchants = GoRoute(
  path: '/merchants',
  builder: (context, state) => const MerchantsScreen(),
  routes: [
    GoRoute(path: 'label', builder: (context, state) => const FirstLabelScreen()),
    GoRoute(path: 'pickups/:id', builder: (context, state) => PickupScreen(_idIn(state))),
    GoRoute(path: 'counts/:id', builder: (context, state) => CountScreen(_idIn(state))),
  ],
);
int _idIn(GoRouterState state) => int.parse(state.pathParameters['id']!);

GoRoute _day({required GlobalKey<NavigatorState> over}) {
  GoRoute aboutStop(String path, Widget Function(String number) screen) => GoRoute(
    path: path,
    parentNavigatorKey: over,
    builder: (context, state) => screen(state.pathParameters['number']!),
  );
  return GoRoute(
    path: '/day',
    builder: (context, state) => const DayScreen(),
    routes: [
      GoRoute(
        path: ':number',
        parentNavigatorKey: over,
        // كل زبون شاشة جديدة، فلا تنتقل إليها ضغطة الذي قبله
        pageBuilder: (context, state) {
          final number = state.pathParameters['number']!;
          return NoTransitionPage(key: ValueKey(number), child: StopScreen(number));
        },
        routes: [
          aboutStop('fail', FailScreen.new),
          aboutStop('different', DifferentScreen.new),
          aboutStop('amount', AmountScreen.new),
          for (final kind in const [AmountKind.partial, AmountKind.swap])
            aboutStop(kind.code, (number) => BackScreen(number, kind)),
          aboutStop('flaw', FlawScreen.new),
        ],
      ),
    ],
  );
}
