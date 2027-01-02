import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'account/account_screen.dart';
import 'account/new_password_screen.dart';
import 'account/new_phone_screen.dart';
import 'amounts/rules_screen.dart';
import 'business/business_list.dart';
import 'business/customers.dart';
import 'business/prices.dart';
import 'business/report.dart';
import 'business/returns.dart';
import 'changes/change_screen.dart';
import 'changes/what_changes_screen.dart';
import 'handovers/hand_screen.dart';
import 'handovers/handover_screen.dart';
import 'handovers/handovers_screen.dart';
import 'assistant/write_request_screen.dart';
import 'help/compensation_screen.dart';
import 'help/complaint_screen.dart';
import 'help/help_lists.dart';
import 'help/help_screen.dart';
import 'help/problem_screen.dart';
import 'help/ticket_screen.dart';
import 'home/home_screen.dart';
import 'home/needs_screen.dart';
import 'link/intake_screen.dart';
import 'link/key_log_screen.dart';
import 'link/key_screen.dart';
import 'link/keys_screen.dart';
import 'link/new_key_screen.dart';
import 'link/webhook_screen.dart';
import 'money/destination_screen.dart';
import 'money/money_screen.dart';
import 'money/old_balance_screen.dart';
import 'money/place_screen.dart';
import 'money/statement_screen.dart';
import 'money/statements_screen.dart';
import 'money/withdraw_screen.dart';
import 'more/more_screen.dart';
import 'new_shipment/new_shipment_screen.dart';
import 'notices/notices_screen.dart';
import 'printing/print_screen.dart';
import 'scan/count_screens.dart';
import 'scan/find_screen.dart';
import 'scan/paper_screen.dart';
import 'session/gate.dart';
import 'session/me.dart';
import 'shipments/add_parcel_screen.dart';
import 'shipments/edit_shipment_screen.dart';
import 'shipments/moves_screen.dart';
import 'shipments/order_screen.dart';
import 'shipments/orders_screen.dart';
import 'shipments/prepare_screen.dart';
import 'shop/goods_screen.dart';
import 'shop/stores_screen.dart';
import 'tabs.dart';
import 'team/add_member_screen.dart';
import 'team/member_screen.dart';
import 'team/team_log_screen.dart';
import 'team/team_screen.dart';
import 'uploads/upload_screen.dart';
import 'uploads/uploads_screen.dart';

/// كل الشاشات خلف البوابة: من لم يدخل أو لم يختر مكان عمله لا يصل أياً منها
final routerProvider = Provider<GoRouter>((ref) {
  final behindGate = GlobalKey<NavigatorState>();
  final router = GoRouter(
    // رابط من البوابة لا شاشة له هنا يفتح أول عمله، لا صفحة خطأ
    onException: (_, _, router) => router.go('/'),
    // «/» وكل قسم ليس من عمله تنتهي عند أول شاشة في عمله، لا عند رفض لا مخرج منه
    redirect: (context, state) {
      final now = ref.read(meProvider).value?.current;
      if (now == null) return null;
      final at = state.matchedLocation;
      final isNotHis = Section.values.any((one) => one.path == at && !one.isFor(now));
      return at == '/' || isNotHis ? Section.firstFor(now).path : null;
    },
    routes: [
      ShellRoute(
        navigatorKey: behindGate,
        builder: (context, state, child) => Gate(child: child),
        routes: [
          GoRoute(path: '/', builder: (context, state) => const SizedBox.shrink()),
          // روابط من نسخة سابقة: اسم الشاشة كان «جاهزة للمندوب»
          GoRoute(path: '/batch', redirect: (_, state) => '/hand${_queryOf(state)}'),
          GoRoute(
            path: '/hand/count',
            builder: (context, state) => ReadyCountScreen(storeId: _storeOf(state)),
          ),
          GoRoute(
            path: '/print',
            builder: (context, state) => PrintScreen([
              for (final one in (state.uri.queryParameters['numbers'] ?? '').split(','))
                if (one.isNotEmpty) one,
            ]),
          ),
          GoRoute(path: '/business/returns', builder: (context, state) => const ReturnsScreen()),
          GoRoute(path: '/business/prices', builder: (context, state) => const PricesScreen()),
          GoRoute(path: '/business/report', builder: (context, state) => const ReportScreen()),
          GoRoute(
            path: '/business/customers',
            builder: (context, state) => const CustomersScreen(),
          ),
          GoRoute(
            path: '/business/list',
            builder: (context, state) => BusinessListScreen(
              state.extra is BusinessList ? state.extra as BusinessList : null,
            ),
          ),
          GoRoute(path: '/notices', builder: (context, state) => const NoticesScreen()),
          GoRoute(path: '/scan', builder: (context, state) => const FindScreen()),
          GoRoute(path: papersPath, builder: (context, state) => const PapersScreen()),
          GoRoute(
            path: '/handovers',
            builder: (context, state) => const HandoversScreen(),
            routes: [
              GoRoute(
                path: ':id',
                builder: (context, state) => HandoverScreen(_id(state) ?? 0),
                routes: [
                  GoRoute(
                    path: 'count',
                    builder: (context, state) => HandoverCountScreen(_id(state) ?? 0),
                  ),
                ],
              ),
            ],
          ),
          // من «طلب جديد»، وتغطي أقسام الأسفل
          GoRoute(
            path: '/uploads',
            builder: (context, state) => const UploadsScreen(),
            routes: [
              GoRoute(path: ':id', builder: (context, state) => UploadScreen(_id(state) ?? 0)),
            ],
          ),
          StatefulShellRoute.indexedStack(
            parentNavigatorKey: behindGate,
            builder: (context, state, shell) => Tabs(shell),
            branches: [
              for (final section in Section.values)
                StatefulShellBranch(routes: [_firstOf(section, over: behindGate)]),
            ],
          ),
        ],
      ),
    ],
  );
  ref
    // أول معرفة بمن دخل لا تنقله: قد يكون جاء من رابط طلب، أو أعاد فتح الصفحة التي كان فيها.
    // وتغيّر مكان العمل أو الخروج منه يبدأ من الأول
    ..listen(workplaceProvider, (before, _) => before == null ? router.refresh() : router.go('/'))
    ..onDispose(router.dispose);
  return router;
});

GoRoute _firstOf(Section section, {required GlobalKey<NavigatorState> over}) => switch (section) {
  Section.home => GoRoute(
    path: section.path,
    builder: (context, state) => const HomeScreen(),
    routes: [
      GoRoute(
        path: 'needs',
        parentNavigatorKey: over,
        builder: (context, state) => const NeedsScreen(),
      ),
    ],
  ),
  Section.hand => GoRoute(
    path: section.path,
    builder: (context, state) => HandScreen(
      storeId: _storeOf(state),
      accountOnly: state.uri.queryParameters['store'] == 'account',
    ),
  ),
  Section.more => GoRoute(
    path: section.path,
    builder: (context, state) => const MoreScreen(),
    routes: [
      GoRoute(
        path: 'goods',
        parentNavigatorKey: over,
        builder: (context, state) => const GoodsScreen(),
      ),
      GoRoute(
        path: 'stores',
        parentNavigatorKey: over,
        builder: (context, state) => const StoresScreen(),
      ),
    ],
  ),
  Section.add => GoRoute(
    path: section.path,
    builder: (context, state) => const NewShipmentScreen(),
  ),
  Section.orders => GoRoute(
    path: section.path,
    builder: (context, state) => const OrdersScreen(),
    routes: [
      GoRoute(
        path: 'prepare',
        parentNavigatorKey: over,
        builder: (context, state) => const PrepareScreen(),
      ),
      // رابط من البوابة، واسمها هناك غير اسمها هنا
      GoRoute(path: 'new', redirect: (_, _) => Section.add.path),
      GoRoute(
        // رابط من نسخة سابقة: البحث صار في «الطلبات» نفسها
        path: 'search',
        redirect: (_, _) => '/orders',
      ),
      GoRoute(
        path: ':number',
        parentNavigatorKey: over,
        builder: (context, state) => OrderScreen(state.pathParameters['number']!),
        routes: [
          GoRoute(
            path: 'edit',
            parentNavigatorKey: over,
            builder: (context, state) => EditShipmentScreen(state.pathParameters['number']!),
          ),
          GoRoute(
            path: 'parcel',
            parentNavigatorKey: over,
            builder: (context, state) => AddParcelScreen(state.pathParameters['number']!),
          ),
          GoRoute(
            path: 'moves',
            parentNavigatorKey: over,
            builder: (context, state) => MovesScreen(state.pathParameters['number']!),
          ),
          GoRoute(
            path: 'changes',
            parentNavigatorKey: over,
            builder: (context, state) => WhatChangesScreen(state.pathParameters['number']!),
            routes: [
              GoRoute(
                path: ':kind',
                parentNavigatorKey: over,
                builder: (context, state) => ChangeScreen(
                  state.pathParameters['number']!,
                  ChangeKind.of(state.pathParameters['kind']!),
                ),
              ),
            ],
          ),
          GoRoute(
            path: 'problem',
            parentNavigatorKey: over,
            builder: (context, state) => ProblemScreen(state.pathParameters['number']!),
          ),
        ],
      ),
    ],
  ),
  Section.money => GoRoute(
    path: section.path,
    builder: (context, state) => const MoneyScreen(),
    routes: [
      GoRoute(
        path: 'places/:place',
        parentNavigatorKey: over,
        builder: (context, state) => PlaceScreen(DuePlace.of(state.pathParameters['place']!)),
      ),
      GoRoute(
        path: 'withdraw',
        parentNavigatorKey: over,
        builder: (context, state) => const WithdrawScreen(),
      ),
      GoRoute(
        path: 'old',
        parentNavigatorKey: over,
        builder: (context, state) => const OldBalanceScreen(),
      ),
      GoRoute(
        path: 'statements',
        parentNavigatorKey: over,
        builder: (context, state) => const StatementsScreen(),
        routes: [
          GoRoute(
            path: ':id',
            parentNavigatorKey: over,
            builder: (context, state) => StatementScreen(_id(state) ?? 0),
          ),
        ],
      ),
    ],
  ),
  Section.help => GoRoute(
    path: section.path,
    builder: (context, state) => const HelpScreen(),
    routes: [
      GoRoute(
        path: 'shipments',
        parentNavigatorKey: over,
        builder: (context, state) => const WhichShipmentScreen(),
      ),
      GoRoute(
        path: 'person',
        parentNavigatorKey: over,
        builder: (context, state) => ComplaintScreen(number: state.uri.queryParameters['number']),
      ),
      GoRoute(
        path: 'write',
        parentNavigatorKey: over,
        builder: (context, state) =>
            WriteRequestScreen(number: state.uri.queryParameters['number']),
      ),
      GoRoute(
        path: 'tickets',
        parentNavigatorKey: over,
        builder: (context, state) => const TicketsScreen(),
        routes: [
          GoRoute(
            path: ':id',
            parentNavigatorKey: over,
            builder: (context, state) => TicketScreen(_id(state) ?? 0),
          ),
        ],
      ),
      GoRoute(
        path: 'compensations',
        parentNavigatorKey: over,
        builder: (context, state) => const CompensationsScreen(),
        routes: [
          GoRoute(
            path: ':id',
            parentNavigatorKey: over,
            builder: (context, state) => CompensationScreen(_id(state) ?? 0),
          ),
        ],
      ),
    ],
  ),
  Section.account => GoRoute(
    path: section.path,
    builder: (context, state) => const AccountScreen(),
    routes: [
      GoRoute(
        path: 'password',
        parentNavigatorKey: over,
        builder: (context, state) => const NewPasswordScreen(),
      ),
      GoRoute(
        path: 'phone',
        parentNavigatorKey: over,
        builder: (context, state) => const NewPhoneScreen(),
      ),
      GoRoute(
        path: 'rules',
        parentNavigatorKey: over,
        builder: (context, state) => const RulesScreen(),
        routes: [
          GoRoute(
            path: 'receivers',
            parentNavigatorKey: over,
            builder: (context, state) => const DestinationScreen(),
          ),
        ],
      ),
      GoRoute(
        path: 'link',
        parentNavigatorKey: over,
        builder: (context, state) => const KeysScreen(),
        routes: [
          GoRoute(
            path: 'new',
            parentNavigatorKey: over,
            builder: (context, state) => const NewKeyScreen(),
          ),
          GoRoute(
            path: ':id',
            parentNavigatorKey: over,
            builder: (context, state) => KeyScreen(_id(state) ?? 0),
            routes: [
              GoRoute(
                path: 'log',
                parentNavigatorKey: over,
                builder: (context, state) => KeyLogScreen(_id(state) ?? 0),
              ),
              GoRoute(
                path: 'webhook',
                parentNavigatorKey: over,
                builder: (context, state) => WebhookScreen(_id(state) ?? 0),
              ),
              GoRoute(
                path: 'intake',
                parentNavigatorKey: over,
                builder: (context, state) => IntakeScreen(_id(state) ?? 0),
              ),
            ],
          ),
        ],
      ),
      GoRoute(
        path: 'team',
        parentNavigatorKey: over,
        builder: (context, state) => const TeamScreen(),
        routes: [
          GoRoute(
            path: 'add',
            parentNavigatorKey: over,
            builder: (context, state) => const AddMemberScreen(),
          ),
          GoRoute(
            path: 'log',
            parentNavigatorKey: over,
            builder: (context, state) => const TeamLogScreen(),
          ),
          GoRoute(
            path: ':id',
            parentNavigatorKey: over,
            builder: (context, state) => MemberScreen(_id(state) ?? 0),
            routes: [
              GoRoute(
                path: 'log',
                parentNavigatorKey: over,
                builder: (context, state) => TeamLogScreen(memberId: _id(state)),
              ),
            ],
          ),
        ],
      ),
    ],
  ),
};

int? _id(GoRouterState state) => int.tryParse(state.pathParameters['id'] ?? '');
int? _storeOf(GoRouterState state) => int.tryParse(state.uri.queryParameters['store'] ?? '');
String _queryOf(GoRouterState state) => state.uri.hasQuery ? '?${state.uri.query}' : '';
