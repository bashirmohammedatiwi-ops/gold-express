import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../changes/asking_change.dart';
import '../changes/what_changes_screen.dart';
import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import '../printing/print_screen.dart';
import '../session/me.dart';
import '../tabs.dart';
import 'where.dart';

/// أول ما في صفحة الطلب: أين هو، وعلى أي محطة، وزر واحد لما عليه الآن
class OrderWhere extends ConsumerStatefulWidget {
  const OrderWhere(this.order, {super.key});
  final OwnShipment order;

  @override
  ConsumerState<OrderWhere> createState() => _OrderWhereState();
}

class _OrderWhereState extends ConsumerState<OrderWhere> with Submitting {
  OwnShipment get _order => widget.order;

  Future<void> _release() async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/hold-back', {
        'numbers': [_order.number],
        'isHeldBack': false,
      }),
    );
    if (!mounted) return;
    refreshHandovers(ref);
    if (isDone) showToast(context, 'رجع إلى طلبات المندوب');
  }

  @override
  Widget build(BuildContext context) {
    final order = _order;
    final palette = context.palette;
    final step = order.next?.step;
    final isHot = order.need != null || step != null;
    // الخطوة تقول أين هو ولماذا، فلا تُكتب الجملة مرتين
    final said = whyNext(step) ?? whereIsFile(order);
    final title = whereTitle(order);
    final why = order.back?.why;
    // «راجع إليك» مرة تكفي، والسؤال بعدها لماذا
    final repeats = said == title || why != null && step == null && order.place == OwnPlace.back;
    final muted = Texts.body.copyWith(color: palette.muted);
    return DecoratedBox(
      position: DecorationPosition.foreground,
      decoration: BoxDecoration(
        borderRadius: Shape.card,
        border: isHot ? Border.all(color: Palette.gold, width: 2) : null,
      ),
      child: AppCard(
        spacing: 14,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 12,
            children: [
              order.need == null
                  ? order.place.mark
                  : const DiamondIcon(LucideIcons.triangleAlert, tone: Tone.warn),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  spacing: 2,
                  children: [
                    Text(title, style: Texts.title),
                    if (!repeats) Text(said, style: muted),
                    if (why != null) Text('السبب: ${inOrderWords(why)}', style: muted),
                  ],
                ),
              ),
            ],
          ),
          if (road.contains(order.place))
            Road([
              for (final place in road) RoadStop(place.icon, place.label),
            ], at: road.indexOf(order.place)),
          ?failureNotice,
          ?_action(step),
        ],
      ),
    );
  }

  Widget _gold(String label, IconData icon, VoidCallback onPressed) =>
      AppButton(label, icon: icon, kind: ButtonKind.gold, isBusy: isBusy, onPressed: onPressed);

  Widget? _action(OwnStep? step) {
    final order = _order;
    final toHand = Section.hand.isFor(ref.watch(nowProvider));
    void openHand() => context.go(handPath(order.storeId));
    Widget? correct(ChangeKind kind) {
      if (order.mayEdit) {
        return _gold(
          'عدّله',
          LucideIcons.pencil,
          () => context.push('/orders/${order.number}/edit'),
        );
      }
      final isOpen = kind == ChangeKind.amount ? order.amount.mayAsk : order.optionOf(kind) != null;
      return isOpen
          ? _gold(
              'صحّحه',
              LucideIcons.pencil,
              () => context.push('${changesPath(order.number)}/${kind.code}'),
            )
          : null;
    }

    return switch (step) {
      OwnStep.print => _gold(
        'اطبع الملصق',
        LucideIcons.printer,
        () => openPrint(context, [order.number]),
      ),
      OwnStep.release => _gold('أعده للمندوب', LucideIcons.bike, _release),
      OwnStep.askCourier when toHand => _gold('اطلب المندوب', LucideIcons.bike, openHand),
      OwnStep.confirmCount when toHand => _gold('أكّد العدد', LucideIcons.check, openHand),
      OwnStep.confirmReturn when toHand => _gold('أكّد أنه رجع', LucideIcons.check, openHand),
      OwnStep.fixPhone => correct(ChangeKind.phone),
      OwnStep.fixAddress => correct(ChangeKind.address),
      OwnStep.raiseAmount => correct(ChangeKind.amount),
      _ => null,
    };
  }
}
