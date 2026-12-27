import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/while_shown.dart';
import 'session.dart';
import 'sign_out.dart';

final _deviceProvider = FutureProvider.autoDispose<OwnDevice>(
  (ref) async => OwnDevice.fromJson(await ref.read(apiProvider).get('/auth/device')),
);

/// هاتف جديد لم يوافق عليه مديره بعد. تتحقق وحدها، فلا يضغط شيئاً وهو واقف أمامه
class WaitingDevice extends ConsumerStatefulWidget {
  const WaitingDevice(this.user, {super.key});
  final StaffMeUser user;

  @override
  ConsumerState<WaitingDevice> createState() => _WaitingDeviceState();
}

class _WaitingDeviceState extends ConsumerState<WaitingDevice> with WhileShown {
  bool _isOffline = false;

  @override
  Duration get every => const Duration(seconds: 5);

  @override
  Future<void> onEach() async {
    try {
      final stage = await ref.read(sessionProvider.notifier).lookAgain();
      if (stage != SignInStage.device) unawaited(HapticFeedback.vibrate());
      if (mounted) setState(() => _isOffline = false);
    } on ApiFailure catch (failure) {
      if (mounted) setState(() => _isOffline = failure == ApiFailure.offline);
    }
  }

  @override
  Widget build(BuildContext context) {
    final StaffMeUser(:fullName, :roleLabel, :branchName) = widget.user;
    return AppScreen(
      title: 'أهلاً ${fullName.split(' ').first}',
      subtitle: [roleLabel, ?branchName].join('، '),
      isBlue: true,
      footer: const [SignOutButton()],
      children: [
        const _Mark(LucideIcons.smartphone, Palette.gold, Palette.onGold),
        const _Words(
          'هاتفك الجديد ينتظر موافقة مدير فرعك',
          'أره هاتفك. تُفتح قائمة يومك هنا وحدها بعد أن يوافق.',
        ),
        if (_isOffline) const Notice('بلا إنترنت. نتأكد عندما يعود.', tone: Tone.warn),
        Loaded(
          ref.watch(_deviceProvider),
          onRetry: () => ref.invalidate(_deviceProvider),
          builder: (device) => Ticket(
            stub: _CallBranch(device),
            children: [
              Text('مدير فرعك', style: Texts.body.copyWith(color: context.palette.muted)),
              Text(device.managerName ?? device.branchName ?? '', style: Texts.title),
              Text(
                'طلبتَ الموافقة ${formatMoment(device.askedAt)}',
                style: Texts.small.copyWith(color: context.palette.muted),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// قال مديره إنه ليس هاتفه. لا يُفتح منه شيء حتى تتبدل الكلمة
class RefusedDevice extends ConsumerWidget {
  const RefusedDevice({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final device = ref.watch(_deviceProvider).value;
    return AppScreen(
      title: 'هذا الهاتف لم يُقبل',
      isBlue: true,
      footer: [
        if (device != null) _CallBranch(device),
        const SignOutButton(label: 'رجوع إلى الدخول'),
      ],
      children: [
        _Mark(LucideIcons.x, context.palette.bad, Palette.onHero),
        _Words(
          'لم يوافق مدير فرعك على هذا الهاتف',
          'تحتاج كلمة مؤقتة جديدة. تأخذها من ${device?.branchName ?? 'فرعك'} وأنت حاضر.',
        ),
      ],
    );
  }
}

class _Mark extends StatelessWidget {
  const _Mark(this.icon, this.fill, this.color);
  final IconData icon;
  final Color fill;
  final Color color;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 34),
    child: Diamond(
      side: 72,
      color: fill,
      child: Icon(icon, size: 42, color: color),
    ),
  );
}

class _Words extends StatelessWidget {
  const _Words(this.title, this.text);
  final String title;
  final String text;

  @override
  Widget build(BuildContext context) => Column(
    spacing: 10,
    children: [
      Text(
        title,
        textAlign: TextAlign.center,
        style: Texts.title.copyWith(color: Palette.onHero, fontSize: 28),
      ),
      Text(
        text,
        textAlign: TextAlign.center,
        style: Texts.body.copyWith(color: Palette.onHeroMuted),
      ),
    ],
  );
}

class _CallBranch extends StatelessWidget {
  const _CallBranch(this.device);
  final OwnDevice device;

  @override
  Widget build(BuildContext context) => switch (device.branchPhone) {
    final phone? => AppButton(
      'اتصل بالفرع',
      icon: LucideIcons.phone,
      kind: ButtonKind.gold,
      onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
    ),
    null => Text(device.branchName ?? 'فرعك'),
  };
}
