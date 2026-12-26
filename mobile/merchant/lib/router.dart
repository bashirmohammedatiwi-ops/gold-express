import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'account/account_screen.dart';
import 'session/gate.dart';
import 'team/add_member_screen.dart';
import 'team/member_screen.dart';
import 'team/team_log_screen.dart';
import 'team/team_screen.dart';

/// كل الشاشات خلف البوابة: من لم يدخل أو لم يختر مكان عمله لا يصل أياً منها
final routerProvider = Provider<GoRouter>(
  (ref) => GoRouter(
    routes: [
      ShellRoute(
        builder: (context, state, child) => Gate(child: child),
        routes: [
          GoRoute(
            path: '/',
            builder: (context, state) => const AccountScreen(),
            routes: [
              GoRoute(
                path: 'team',
                builder: (context, state) => const TeamScreen(),
                routes: [
                  GoRoute(path: 'add', builder: (context, state) => const AddMemberScreen()),
                  GoRoute(path: 'log', builder: (context, state) => const TeamLogScreen()),
                  GoRoute(
                    path: ':id',
                    builder: (context, state) =>
                        MemberScreen(int.tryParse(state.pathParameters['id'] ?? '') ?? 0),
                    routes: [
                      GoRoute(
                        path: 'log',
                        builder: (context, state) =>
                            TeamLogScreen(memberId: int.tryParse(state.pathParameters['id'] ?? '')),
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
  ),
);
