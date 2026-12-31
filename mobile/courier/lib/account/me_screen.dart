import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/day_figures.dart';
import '../day/work_day.dart';
import '../session/session.dart';
import '../session/sign_out.dart';
import '../store/kept_lists.dart';

/// من هو، وفرعه، والخروج
class MeScreen extends ConsumerWidget {
  const MeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(courierProvider);
    final day = ref.watch(workDayProvider);
    final branch = day?.server.branchName ?? me.branchName;
    final branchPhone = day?.server.branchPhone;
    final unsent = day?.unsent ?? 0;
    final main = ref.watch(teamProvider).value?.main;
    LineRow call(IconData icon, String title, String note, String phone) => LineRow(
      mark: DiamondIcon(icon),
      title: title,
      note: '$note، ${formatPhone(phone)}',
      onTap: () => launchUrl(Uri(scheme: 'tel', path: phone)),
    );
    return AppScreen(
      title: me.fullName,
      subtitle: [me.roleLabel, ?branch].join('، '),
      onBack: () => context.go('/account'),
      footer: [
        if (unsent > 0)
          Notice(
            '$unsent لم تصل السيرفر بعد. إذا خرجت تبقى في هاتفك، وتُرسل عندما تدخل أنت من جديد.',
            tone: Tone.warn,
          ),
        const SignOutButton(kind: ButtonKind.danger),
      ],
      children: [
        AppCard.rows([
          if (branchPhone != null)
            call(LucideIcons.phone, branch ?? 'فرعك', 'اتصل بالفرع', branchPhone),
          if (main != null)
            call(LucideIcons.users, main.courierName, 'مندوبك الرئيسي، تسلّمه نقدك', main.phone),
          LineRow(
            mark: const DiamondIcon(LucideIcons.clipboardList),
            title: 'كشوف التوزيع',
            note: 'كل قائمة خرجت بها، وكيف انتهت',
            onTap: () => context.go('/account/me/manifests'),
          ),
        ]),
        AppCard(
          spacing: 0,
          children: [
            FactLine('هاتفك', formatPhone(me.phone)),
            if (branch != null) FactLine('فرعك', branch),
          ],
        ),
        const Notice('مكانك يُسجل مع كل نتيجة وكل بلاغ، ولا يُسجل بينها.'),
      ],
    );
  }
}
