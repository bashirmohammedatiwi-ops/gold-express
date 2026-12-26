import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/order_screen.dart';
import '../shipments/shipment_data.dart';
import 'help_data.dart';
import 'open_sent.dart';
import 'photo_card.dart';
import 'writing.dart';

const _kinds = [
  (OwnProblem.late, LucideIcons.search),
  (OwnProblem.damaged, LucideIcons.packageX),
  (OwnProblem.missingPiece, LucideIcons.scissors),
  (OwnProblem.wrongGoods, LucideIcons.repeat),
];

/// «عندي مشكلة» في شحنة: يختار ما حدث، والبقية عندنا
class ProblemScreen extends ConsumerStatefulWidget {
  const ProblemScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<ProblemScreen> createState() => _ProblemScreenState();
}

class _ProblemScreenState extends ConsumerState<ProblemScreen> with Submitting, Reporting {
  final _text = TextEditingController();
  OwnProblem? _kind;
  List<int> _photos = const [];

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send(OwnProblem kind) async {
    final sent = await report(
      kind,
      number: widget.number,
      text: _text.text,
      photoIds: kind.photosNeeded > 0 ? _photos : const [],
    );
    if (mounted && sent != null) openSent(context, sent);
  }

  @override
  Widget build(BuildContext context) {
    final provider = shipmentProvider(widget.number);
    final found = ref.watch(provider);
    final kind = _kind;
    return AppScreen(
      title: 'مشكلة في شحنة',
      subtitle: found.value?.recipientName ?? widget.number,
      startsWithCard: false,
      onBack: () => backToOrders(context),
      footer: [
        if (found.value?.mayReport ?? false)
          AppButton(
            'أرسل المشكلة',
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: kind == null || _photos.length < kind.photosNeeded
                ? null
                : () => _send(kind),
          ),
      ],
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (shipment) => shipment.mayReport
              ? _form(context, shipment)
              : const Notice('لم نستلم هذه الشحنة، فلا شيء عندنا عنها.'),
        ),
      ],
    );
  }

  Widget _form(BuildContext context, OwnShipment shipment) {
    final now = ref.watch(nowProvider);
    final kinds = [
      for (final one in _kinds)
        if (now.mayReport(one.$1)) one,
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        for (var at = 0; at < kinds.length; at += 2)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 14,
              children: [
                for (final (kind, icon) in kinds.skip(at).take(2))
                  Expanded(
                    child: BigChoice(
                      kind.label,
                      icon: icon,
                      isChosen: kind == _kind,
                      onTap: () => setState(() => _kind = kind),
                    ),
                  ),
              ],
            ),
          ),
        // تبقى إذا غيّر رأيه في نوع المشكلة
        Offstage(
          offstage: (_kind?.photosNeeded ?? 0) == 0,
          child: PhotoCard(
            _kind?.photosLabel ?? '',
            needed: _kind?.photosNeeded ?? 0,
            onChanged: (photos) => setState(() => _photos = photos),
          ),
        ),
        if (now.mayReport(OwnProblem.wrongLine) || now.mayReport(OwnProblem.person))
          AppCard.rows([
            if (now.mayReport(OwnProblem.wrongLine))
              LineRow(
                title: OwnProblem.wrongLine.label,
                onTap: () => askAboutMoney(
                  context,
                  OwnProblem.wrongLine,
                  title: OwnProblem.wrongLine.label,
                  number: shipment.number,
                ),
              ),
            if (now.mayReport(OwnProblem.person))
              LineRow(
                title: OwnProblem.person.label,
                onTap: () => context.push('/help/person?number=${shipment.number}'),
              ),
          ]),
        Disclosure(
          'أضف شرحاً، اختياري',
          children: [AppField('ماذا حدث؟', controller: _text, lines: 3, error: errorOf('text'))],
        ),
        Text(
          'عندنا القيمة المعلنة وكل حركات الشحنة. لا تكتبها.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
        ?failureNotice,
      ],
    );
  }
}
