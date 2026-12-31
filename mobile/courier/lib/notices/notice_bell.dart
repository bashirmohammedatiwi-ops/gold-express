import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'notices.dart';

/// في شاشات يومه، لا فوق الزبون: عند الباب يكفيه ما أمامه، وما ينتظره له بطاقته هناك
class NoticeBell extends ConsumerWidget {
  const NoticeBell({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unread = ref.watch(unreadProvider).value ?? 0;
    return Badge(
      isLabelVisible: unread > 0,
      backgroundColor: Palette.gold,
      textColor: Palette.onGold,
      label: Text(unread > 99 ? '99+' : '$unread', semanticsLabel: 'غير مقروء $unread'),
      child: HeaderAction(LucideIcons.bell, 'التنبيهات', () => context.go('/day/notices')),
    );
  }
}
