import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'notice_data.dart';

class NoticeBell extends ConsumerWidget {
  const NoticeBell({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final member = ref.watch(nowProvider).memberId;
    final count = ref.watch(unreadProvider(member)).value;
    return Stack(
      children: [
        HeaderAction(LucideIcons.bell, 'التنبيهات', () => context.push('/notices')),
        if (count != null && count > 0)
          PositionedDirectional(
            top: 0,
            end: 0,
            child: IgnorePointer(
              child: Container(
                constraints: const BoxConstraints(maxWidth: 36, maxHeight: 24),
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                decoration: const BoxDecoration(
                  color: Palette.gold,
                  borderRadius: BorderRadius.all(Radius.circular(12)),
                ),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    count > 99 ? '99+' : '$count',
                    semanticsLabel: 'غير مقروء $count',
                    textDirection: TextDirection.ltr,
                    style: Texts.small.copyWith(color: Palette.onGold, fontWeight: FontWeight.bold),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
