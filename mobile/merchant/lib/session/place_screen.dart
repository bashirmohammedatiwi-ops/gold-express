import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'me.dart';
import 'sign_out.dart';
import 'welcome.dart';

/// أين يعمل الآن: من له أكثر من تاجر، ومن وصلته دعوة
class PlaceScreen extends StatelessWidget {
  const PlaceScreen({super.key});

  @override
  Widget build(BuildContext context) => const Welcome(
    title: 'أين تعمل الآن؟',
    text: 'تستطيع أن تبدّل لاحقاً من حسابك.',
    children: [Places(), SignOutButton()],
  );
}

class Places extends ConsumerStatefulWidget {
  const Places({super.key, this.onChosen});
  final VoidCallback? onChosen;

  @override
  ConsumerState<Places> createState() => _PlacesState();
}

class _PlacesState extends ConsumerState<Places> with Submitting {
  Future<void> _enter(String path, int memberId) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/$path', {'memberId': memberId}),
    );
    if (!isDone || !mounted) return;
    ref.invalidate(meProvider);
    widget.onChosen?.call();
  }

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(meProvider).value;
    if (me == null) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        ?failureNotice,
        for (final invite in me.invites)
          AppCard(
            tone: CardTone.waiting,
            children: [
              Text('دعوة من ${invite.merchantName}', style: Texts.strong),
              Text('${invite.job.label}. تنتهي ${formatMoment(invite.endsAt)}'),
              AppButton(
                'أقبل وأبدأ',
                kind: ButtonKind.gold,
                isBusy: isBusy,
                onPressed: () => _enter('invites/accept', invite.memberId),
              ),
            ],
          ),
        if (me.places.isNotEmpty)
          AppCard.rows([
            for (final place in me.places)
              LineRow(
                title: place.merchantName,
                note: place.job.label,
                mark: Dot(place.memberId == me.current?.memberId ? Tone.good : Tone.neutral),
                onTap: () => _enter('place', place.memberId),
              ),
          ]),
        if (me.invites.isEmpty && me.places.isEmpty)
          const AppCard(
            children: [Text('لا تعمل عند تاجر الآن. اطلب من صاحب الحساب أن يضيف رقمك.')],
          ),
      ],
    );
  }
}
