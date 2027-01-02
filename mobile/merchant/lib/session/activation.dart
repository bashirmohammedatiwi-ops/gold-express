import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../home/new_devices.dart';
import '../tabs.dart';
import 'me.dart';

final _activationProvider = FutureProvider.autoDispose<OwnActivationPageNow?>((ref) async {
  ref.refreshWhileShown();
  final page = OwnActivationPage.fromJson(
    await ref.read(apiProvider).get('/merchant-app/activation'),
  );
  // وافقت الإدارة، فتُفتح أقسامه كلها
  if (page.now == null) ref.invalidate(meProvider);
  return page.now;
});

/// رئيسية صاحب الحساب حتى توافق الإدارة: ما بقي، وما يستطيعه الآن
class ActivationHome extends ConsumerWidget {
  const ActivationHome({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final activation = ref.watch(_activationProvider);
    return AppScreen(
      title: now.merchantName,
      actions: [HeaderWord(Section.more.tab.label, () => context.go(Section.more.path))],
      onRefresh: () => ref.refresh(_activationProvider.future),
      footer: [
        AppButton(
          'طلب جديد',
          icon: LucideIcons.plus,
          kind: ButtonKind.gold,
          onPressed: () => context.go('/new'),
        ),
        AppButton(
          'ملف Excel',
          icon: LucideIcons.fileSpreadsheet,
          kind: ButtonKind.plain,
          onPressed: () => context.push('/uploads'),
        ),
      ],
      children: [
        ...newDevicesOf(ref),
        const _Waiting(),
        Loaded(
          activation,
          onRetry: () => ref.invalidate(_activationProvider),
          builder: (at) => at == null ? const SizedBox.shrink() : _Steps(at),
        ),
      ],
    );
  }
}

/// أول ما يراه، ولا يُغلق
class _Waiting extends StatelessWidget {
  const _Waiting();

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return MergeSemantics(
      child: DecoratedBox(
        decoration: BoxDecoration(color: palette.goldWash, borderRadius: Shape.card),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            spacing: 14,
            children: [
              Icon(LucideIcons.hourglass, color: palette.goldText),
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('حسابك ينتظر موافقة الإدارة', style: Texts.strong),
                    Text('أضف طلباتك الآن. طلب المال يُفتح بعد أن نتصل بك.'),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Steps extends StatelessWidget {
  const _Steps(this.at);
  final OwnActivationPageNow at;

  @override
  Widget build(BuildContext context) {
    final OwnActivationPageNow(:linkedAt, :signedAt, :callTail, :branchName) = at;
    return AppCard.rows([
      if (linkedAt != null)
        LineRow(
          mark: const DiamondIcon(LucideIcons.check, tone: Tone.good),
          title: 'ربطت هاتفك',
          note: formatMoment(linkedAt),
        ),
      if (signedAt != null)
        LineRow(
          mark: const DiamondIcon(LucideIcons.check, tone: Tone.good),
          title: 'وقّعت الورقة',
          note: '${formatMoment(signedAt)}، $branchName',
        )
      else
        LineRow(
          mark: const DiamondIcon(LucideIcons.penLine, tone: Tone.warn),
          title: 'وقّع الورقة في $branchName',
          note: 'يصورها الموظف ويرسلها إلى الإدارة',
        ),
      LineRow(
        mark: DiamondIcon(LucideIcons.phone, tone: signedAt == null ? Tone.neutral : Tone.warn),
        title: 'نتصل بك',
        note: 'على الرقم المنتهي بـ$callTail',
      ),
    ]);
  }
}
