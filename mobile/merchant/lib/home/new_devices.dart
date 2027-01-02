import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../session/me.dart';

/// الرموز مطفأة: أجهزة تعرف كلمته وتطلب الدخول. يقف أمام الجهازين معاً، فلا ينتظر دقيقة
final _newDevicesProvider = FutureProvider.autoDispose<List<NewDevice>>((ref) async {
  if (ref.watch(codeSourceProvider).value != CodeSource.password) return const [];
  ref.refreshWhileShown(every: const Duration(seconds: 5));
  final devices = await ref.read(apiProvider).getList('/merchant-app/new-devices');
  return [for (final device in devices) NewDevice.fromJson(device)];
});

List<Widget> newDevicesOf(WidgetRef ref) => [
  for (final device in ref.watch(_newDevicesProvider).value ?? const <NewDevice>[])
    _NewDeviceCard(device, key: ValueKey(('device', device.id))),
];

class _NewDeviceCard extends ConsumerStatefulWidget {
  const _NewDeviceCard(this.device, {super.key});
  final NewDevice device;

  @override
  ConsumerState<_NewDeviceCard> createState() => _NewDeviceCardState();
}

class _NewDeviceCardState extends ConsumerState<_NewDeviceCard> with Submitting {
  Future<void> _decide({required bool approve}) async {
    final path = '/merchant-app/new-devices/${widget.device.id}/decision';
    final isDone = await submit(() => ref.read(apiProvider).post(path, {'approve': approve}));
    if (!isDone) return;
    ref.invalidate(_newDevicesProvider);
    if (!mounted) return;
    showToast(context, approve ? 'دخل الجهاز الجديد' : 'منعناه. غيّر كلمة سرك الآن');
    if (!approve) context.go('/account/password');
  }

  @override
  Widget build(BuildContext context) {
    final NewDevice(:name, :askedAt) = widget.device;
    return AppCard(
      tone: CardTone.waiting,
      children: [
        const Text('جهاز جديد يريد الدخول إلى حسابك. هل هذا أنت؟', style: Texts.title),
        Text('$name، ${formatMoment(askedAt)}'),
        const Text('إذا لم تكن أنت فقد عرف غيرك كلمة سرك.'),
        ?failureNotice,
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton('نعم، أنا', isBusy: isBusy, onPressed: () => _decide(approve: true)),
            ),
            Expanded(
              child: AppButton(
                'لا، امنعه',
                kind: ButtonKind.plain,
                onPressed: isBusy ? null : () => _decide(approve: false),
              ),
            ),
          ],
        ),
      ],
    );
  }
}
