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
import 'taking_photos.dart';
import 'writing.dart';

const _kinds = [
  (OwnProblem.late, LucideIcons.packageSearch, Tone.warn),
  (OwnProblem.damaged, LucideIcons.packageX, Tone.bad),
  (OwnProblem.missingPiece, LucideIcons.puzzle, Tone.warn),
  (OwnProblem.wrongGoods, LucideIcons.shuffle, Tone.warn),
  (OwnProblem.wrongLine, LucideIcons.banknote, Tone.neutral),
  (OwnProblem.person, LucideIcons.userX, Tone.neutral),
];

String? _noteOf(OwnProblem kind) => switch (kind) {
  OwnProblem(photosNeeded: 1) => 'تحتاج صورة',
  OwnProblem(photosNeeded: 2) => 'تحتاج صورتين',
  OwnProblem.person => 'لا يراها هو',
  _ => null,
};

/// «عندي مشكلة» في شحنة: يختار ما حدث، ثم صوره إذا احتاجها، والبقية عندنا
class ProblemScreen extends ConsumerStatefulWidget {
  const ProblemScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<ProblemScreen> createState() => _ProblemScreenState();
}

class _ProblemScreenState extends ConsumerState<ProblemScreen>
    with Submitting, Reporting, TakingPhotos {
  final _text = TextEditingController();

  /// ما اختاره. صوره وشرحه يبقيان إذا عاد واختار غيره
  OwnProblem? _kind;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _choose(OwnProblem? kind) => switch (kind) {
    OwnProblem.wrongLine => askAboutMoney(
      context,
      OwnProblem.wrongLine,
      title: OwnProblem.wrongLine.label,
      number: widget.number,
    ),
    OwnProblem.person => context.push('/help/person?number=${widget.number}'),
    _ => setState(() {
      failure = null;
      _kind = kind;
    }),
  };

  Future<void> _send(OwnProblem kind) async {
    final sent = await report(
      kind,
      number: widget.number,
      text: _text.text,
      photoIds: kind.photosNeeded > 0 ? [...sentPhotos.keys] : const [],
    );
    if (mounted && sent != null) openSent(context, sent);
  }

  @override
  Widget build(BuildContext context) {
    final provider = shipmentProvider(widget.number);
    final found = ref.watch(provider);
    final shipment = found.value;
    final name = shipment?.recipientName ?? widget.number;
    if (_kind case final kind? when shipment?.mayReport ?? false) {
      return PopScope(
        canPop: false,
        onPopInvokedWithResult: (didPop, _) => didPop ? null : _choose(null),
        child: _details(kind, name),
      );
    }
    return AppScreen(
      title: 'ماذا حدث؟',
      subtitle: name,
      onBack: () => backToOrders(context),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (shipment) => shipment.mayReport
              ? _Choices(onChoose: _choose)
              : const Notice('لم نستلم هذه الشحنة، فلا شيء عندنا عنها.'),
        ),
      ],
    );
  }

  Widget _details(OwnProblem kind, String name) {
    final missing = kind.photosNeeded - sentPhotos.length;
    return AppScreen(
      title: kind.label,
      subtitle: name,
      onBack: () => _choose(null),
      footer: [
        if (kind.photosNeeded > 0 && hasUnsentPhoto)
          AppButton(
            'أعد إرسال الصورة',
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: resendPhoto,
          )
        else if (missing > 0)
          AppButton(
            sentPhotos.isEmpty ? 'صوّر' : 'صوّر الثانية',
            icon: LucideIcons.camera,
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: takePhoto,
          )
        else
          AppButton(
            'أرسل المشكلة',
            kind: ButtonKind.gold,
            isBusy: isBusy,
            onPressed: () => _send(kind),
          ),
      ],
      children: [
        if (kind.photosNeeded > 0) ...[
          Text(kind.photosLabel, style: Texts.strong),
          LayoutBuilder(
            builder: (context, room) {
              final side = (room.maxWidth - 10) / 2;
              return SentPhotos(
                sentPhotos,
                side: side,
                onRemove: removePhoto,
                next: sentPhotos.length < mostPhotos && !isBusy
                    ? _NextPhoto(side, isNeeded: missing > 0, onTap: takePhoto)
                    : null,
              );
            },
          ),
          if (missing > 0 && !isBusy) FromLibrary(takePhoto),
          ...photoNotices,
        ] else
          ?failureNotice,
        AppField('أضف شرحاً، اختياري', controller: _text, lines: 3, error: errorOf('text')),
        Text(
          'عندنا القيمة المعلنة وكل حركات الشحنة. لا تكتبها.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}

/// مربع لكل ما في عمله أن يبلّغ عنه
class _Choices extends ConsumerWidget {
  const _Choices({required this.onChoose});
  final ValueChanged<OwnProblem> onChoose;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final mine = _kinds.where((one) => now.mayReport(one.$1)).toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [
        for (var at = 0; at < mine.length; at += 2)
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 10,
              children: [
                for (final (kind, icon, tone) in mine.skip(at).take(2))
                  Expanded(
                    child: ChoiceTile(
                      kind.label,
                      note: _noteOf(kind),
                      icon: icon,
                      tone: tone,
                      onTap: () => onChoose(kind),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}

/// مكان الصورة التالية بين ما وصل. ذهبي ما دامت مطلوبة
class _NextPhoto extends StatelessWidget {
  const _NextPhoto(this.side, {required this.isNeeded, required this.onTap});
  final double side;
  final bool isNeeded;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final color = isNeeded ? palette.goldText : palette.link;
    return Semantics(
      button: true,
      label: isNeeded ? 'صورة مطلوبة' : 'أضف صورة أخرى',
      child: Material(
        color: isNeeded ? palette.goldWash : palette.tint,
        borderRadius: context.shape.control,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox.square(
            dimension: side,
            child: Icon(LucideIcons.camera, size: 30, color: color),
          ),
        ),
      ),
    );
  }
}
