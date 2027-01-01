import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/hand_orders.dart';
import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import '../printing/print_screen.dart';
import '../session/me.dart';
import '../tabs.dart';

/// أول ما في الرئيسية: ماذا يعمل الآن بما عنده من طلبات، وزر واحد يعمله
class NextCard extends ConsumerWidget {
  const NextCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!Section.hand.isFor(now)) return const SizedBox.shrink();
    // الخطأ والانتظار يقولهما ما تحتها، فلا يظهران مرتين
    final work = ref.watch(handoverWorkProvider).value;
    if (work == null) return const SizedBox.shrink();
    final here = [
      for (final one in work.confirms)
        if (one.kind == HandoverKind.pickup) one,
    ];
    if (here.isNotEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 14,
        children: [for (final one in here) _Here(one)],
      );
    }
    final waiting = [
      for (final place in work.places)
        if (place.ready > 0 && place.pickup == null) place,
    ];
    if (waiting.isNotEmpty) return _Yours(waiting);
    final asked = [
      for (final place in work.places)
        if (place.pickup != null) place,
    ];
    if (asked.isNotEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 14,
        children: [for (final place in asked) _Coming(place)],
      );
    }
    return _Card(
      icon: const DiamondIcon(LucideIcons.packagePlus),
      title: 'لا طلبات عندك الآن',
      note: 'أضف طلباً، ثم اطبع ملصقه، ثم اطلب المندوب.',
      actions: [
        if (Section.add.isFor(now))
          AppButton(
            'أضف طلباً',
            icon: LucideIcons.plus,
            kind: ButtonKind.gold,
            onPressed: () => context.go(Section.add.path),
          ),
      ],
    );
  }
}

class _Here extends StatelessWidget {
  const _Here(this.count);
  final OwnHandoverRow count;

  @override
  Widget build(BuildContext context) => _Card(
    isHot: true,
    icon: const DiamondIcon(LucideIcons.bike, tone: Tone.warn),
    title: 'المندوب عندك الآن',
    note: [
      'عدّها ${count.courierName ?? 'المندوب'}: ${countOrders(count.count)}. تأكد من العدد وسلّمها.',
      ?count.storeName,
    ].join(' '),
    actions: [
      AppButton(
        'أكّد العدد وسلّم',
        icon: LucideIcons.check,
        kind: ButtonKind.gold,
        onPressed: () => context.push('/handovers/${count.id}'),
      ),
    ],
  );
}

class _Yours extends StatelessWidget {
  const _Yours(this.places);
  final List<OwnPickupPlace> places;

  @override
  Widget build(BuildContext context) {
    final going = places.fold(0, (sum, one) => sum + one.ready);
    final bare = places.fold(0, (sum, one) => sum + one.unprinted);
    final shops = places.length > 1 ? ' في ${places.length} متاجر' : '';
    return _Card(
      isHot: true,
      icon: const DiamondIcon(LucideIcons.package, tone: Tone.warn),
      title: going == 1
          ? 'طلب واحد عندك، لم يُرسل بعد'
          : '${countOrders(going)} عندك$shops، لم تُرسل بعد',
      note: switch (bare) {
        0 => going == 1 ? 'ملصقه مطبوع. بقي أن تطلب المندوب.' : 'كلها مطبوعة. بقي أن تطلب المندوب.',
        1 when going == 1 => 'يحتاج ملصقاً، ثم تطلب المندوب.',
        1 => 'واحد يحتاج ملصقاً، ثم تطلب المندوب.',
        _ => '${formatNumber(bare)} تحتاج ملصقاً، ثم تطلب المندوب.',
      },
      actions: [
        AppButton(
          going == 1 ? 'جهّزه للمندوب' : 'جهّزها للمندوب',
          icon: LucideIcons.bike,
          kind: ButtonKind.gold,
          onPressed: () => context.go(handPath(places.first.storeId)),
        ),
      ],
    );
  }
}

class _Coming extends ConsumerWidget {
  const _Coming(this.place);
  final OwnPickupPlace place;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final pickup = place.pickup!;
    final bare = place.unprinted;
    final isWrong = pickup.isLate || pickup.missed != null;
    return _Card(
      isHot: isWrong,
      icon: DiamondIcon(
        isWrong ? LucideIcons.clockAlert : LucideIcons.calendarCheck,
        tone: isWrong ? Tone.bad : Tone.good,
      ),
      title: pickupText(pickup),
      note: [
        if (pickup.missed case final missed?) 'زارك مندوب ولم يستلم: $missed.',
        'جاهز له: ${countOrders(place.ready)}${bare == 0
            ? ''
            : bare == place.ready
            ? '، بلا ملصق'
            : '، منها ${formatNumber(bare)} بلا ملصق'}.',
        ?place.storeName,
      ].join(' '),
      actions: [
        if (bare > 0)
          AppButton(
            'اطبع الناقص (${formatNumber(bare)})',
            icon: LucideIcons.printer,
            kind: ButtonKind.gold,
            onPressed: () async {
              try {
                final numbers = await unprintedAt(ref, place);
                if (context.mounted && numbers.isNotEmpty) await openPrint(context, numbers);
              } on ApiFailure catch (problem) {
                if (context.mounted) showToast(context, problem.message);
              }
            },
          ),
        AppButton(
          'افتح موعد المندوب',
          kind: ButtonKind.plain,
          onPressed: () => context.go(handPath(place.storeId)),
        ),
      ],
    );
  }
}

class _Card extends StatelessWidget {
  const _Card({
    required this.icon,
    required this.title,
    required this.note,
    required this.actions,
    this.isHot = false,
  });
  final Widget icon;
  final String title;
  final String note;
  final List<Widget> actions;

  /// ينتظر يده الآن، فإطاره ذهبي
  final bool isHot;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    position: DecorationPosition.foreground,
    decoration: BoxDecoration(
      borderRadius: Shape.card,
      border: isHot ? Border.all(color: Palette.gold, width: 2) : null,
    ),
    child: AppCard(
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 12,
          children: [
            icon,
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                spacing: 2,
                children: [
                  Text(title, style: Texts.title),
                  Text(note, style: Texts.body.copyWith(color: context.palette.muted)),
                ],
              ),
            ),
          ],
        ),
        ...actions,
      ],
    ),
  );
}
