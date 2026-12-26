import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/work_day.dart';
import '../session/session.dart';
import '../session/sign_out.dart';

class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(courierProvider);
    final day = ref.watch(workDayProvider);
    final unsent = day?.unsent ?? 0;
    return AppScreen(
      title: me.fullName,
      subtitle: me.roleLabel,
      children: [
        AppCard.rows([
          LineRow(label: 'هاتفك', title: formatPhone(me.phone)),
          LineRow(label: 'فرعك', title: day?.server.branchName ?? me.branchName ?? ''),
          if (day?.server.branchPhone case final phone?)
            LineRow(
              title: 'اتصل بالفرع',
              note: formatPhone(phone),
              mark: const Icon(LucideIcons.phone),
              onTap: () => launchUrl(Uri(scheme: 'tel', path: phone)),
            ),
        ]),
        if (unsent > 0)
          Notice(
            '$unsent لم تصل السيرفر بعد. إذا خرجت تبقى في هاتفك، وتُرسل عندما تدخل أنت من جديد.',
            tone: Tone.warn,
          ),
        const SignOutButton(),
      ],
    );
  }
}
