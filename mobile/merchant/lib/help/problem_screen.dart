import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/order_screen.dart';
import '../shipments/shipment_data.dart';
import 'help_data.dart';
import 'open_sent.dart';
import 'sent_photos.dart';
import 'taking_photos.dart';
import 'ticket_row.dart';

const _kinds = [
  (OwnProblem.late, LucideIcons.packageSearch, Tone.warn),
  (OwnProblem.damaged, LucideIcons.packageX, Tone.bad),
  (OwnProblem.missingPiece, LucideIcons.puzzle, Tone.warn),
  (OwnProblem.wrongGoods, LucideIcons.shuffle, Tone.warn),
  (OwnProblem.wrongLine, LucideIcons.banknote, Tone.neutral),
  (OwnProblem.person, LucideIcons.userX, Tone.neutral),
  (OwnProblem.other, LucideIcons.penLine, Tone.neutral),
];

String? _noteOf(OwnProblem kind) => switch (kind) {
  OwnProblem(photosNeeded: 1) => 'تحتاج صورة',
  OwnProblem(photosNeeded: 2) => 'تحتاج صورتين',
  OwnProblem.person => 'لا يراها هو',
  OwnProblem.other => 'اكتب لفريق الدعم',
  OwnProblem.wrongLine => 'اذكر المبلغ الصحيح',
  _ => 'طلب متابعة',
};

/// «عندي مشكلة» في شحنة: يختار ما حدث، ثم صوره إذا احتاجها، والبقية عندنا
class ProblemScreen extends ConsumerWidget {
  const ProblemScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.can(MemberPower.shipmentsRead) || !now.usesHelp || now.isActivating) {
      return AppScreen(
        title: 'ماذا حدث؟',
        onBack: () => backToOrders(context),
        children: const [Notice('لا يمكنك فتح بلاغ في هذا الحساب.')],
      );
    }
    final provider = shipmentProvider(number);
    final found = ref.watch(provider);
    final shipment = switch (found.error) {
      ApiFailure(status: 401 || 403 || 404) => null,
      _ => found.value,
    };
    if (shipment == null || shipment.number != number) {
      return AppScreen(
        title: 'ماذا حدث؟',
        onBack: () => backToOrders(context),
        children: [
          if (found.isLoading)
            const Center(child: CircularProgressIndicator())
          else
            AppButton('أعد تحميل الشحنة', onPressed: () => ref.invalidate(provider)),
        ],
      );
    }
    final scope = (
      member: now.memberId,
      number: number,
      changedAt: shipment.statusChangedAt,
      reportable: shipment.mayReport,
    );
    final help = ref.watch(shipmentHelpProvider(scope));
    if (!help.hasValue || help.hasError) {
      return AppScreen(
        title: 'ماذا حدث؟',
        onBack: () => backToOrders(context),
        children: [
          if (help.isLoading)
            const Center(child: CircularProgressIndicator())
          else
            AppButton(
              'أعد تحميل الخيارات',
              onPressed: () => ref.invalidate(shipmentHelpProvider(scope)),
            ),
        ],
      );
    }
    final hints = help.value;
    final available =
        hints?.problems ??
        [
          for (final item in _kinds)
            if (item.$1 != OwnProblem.wrongLine &&
                (item.$1 != OwnProblem.late ||
                    !const [OwnPlace.arrived, OwnPlace.ended].contains(shipment.place)))
              item.$1,
        ];
    final choices = [
      for (final kind in available)
        if (_kinds.any((item) => item.$1 == kind) &&
            now.mayReport(kind) &&
            (kind == OwnProblem.other ? now.can(MemberPower.ticketsOpen) : shipment.mayReport))
          kind,
    ];
    return _Select(
      key: ValueKey((scope, shipment.place, Object.hashAll(choices))),
      shipment: shipment,
      choices: choices,
      existing: hints?.existing ?? const {},
      tickets: hints?.tickets ?? const [],
      onRefresh: () {
        ref.invalidate(shipmentHelpProvider(scope));
        return ref.refresh(provider.future);
      },
    );
  }
}

class _Select extends StatefulWidget {
  const _Select({
    super.key,
    required this.shipment,
    required this.choices,
    required this.tickets,
    required this.existing,
    required this.onRefresh,
  });
  final OwnShipment shipment;
  final List<OwnProblem> choices;
  final List<OwnTicketRow> tickets;
  final Map<OwnProblem, int> existing;
  final Future<void> Function() onRefresh;

  @override
  State<_Select> createState() => _SelectState();
}

class _SelectState extends State<_Select> {
  OwnProblem? _kind;

  @override
  Widget build(BuildContext context) {
    final shipment = widget.shipment;
    final number = shipment.number;
    if (_kind case final kind?) {
      // لكل سبب نموذج وصور ومعرّف إعادة محاولة مستقلة.
      return _Details(
        key: ValueKey(kind),
        shipment: shipment,
        kind: kind,
        onBack: () => setState(() => _kind = null),
      );
    }
    return AppScreen(
      title: 'ماذا حدث؟',
      subtitle: [?shipment.recipientName, number].join(' · '),
      onBack: () => backToOrders(context),
      onRefresh: widget.onRefresh,
      children: [
        AppCard.rows([
          LineRow(
            title: shipment.title,
            note: shipment.placeText,
            mark: const DiamondIcon(LucideIcons.package),
          ),
        ]),
        if (!shipment.mayReport)
          const Notice('لم نستلم هذه الشحنة، فلا يمكن فتح بلاغ فقدان أو تلف.'),
        if (widget.tickets.isNotEmpty) _Previous(widget.tickets),
        if (widget.choices.isNotEmpty) ...[
          const SectionTitle('اختر سبب التذكرة'),
          TileGrid([
            for (final kind in widget.choices)
              ChoiceTile(
                kind.label,
                note: widget.existing.containsKey(kind)
                    ? 'تابع طلب ${widget.existing[kind]}'
                    : _noteOf(kind),
                icon: _kinds.firstWhere((item) => item.$1 == kind).$2,
                tone: _kinds.firstWhere((item) => item.$1 == kind).$3,
                onTap: () => switch (kind) {
                  _ when widget.existing.containsKey(kind) => context.push(
                    '/help/tickets/${widget.existing[kind]}',
                  ),
                  OwnProblem.person => context.push('/help/person?number=$number'),
                  _ => setState(() => _kind = kind),
                },
              ),
          ]),
        ] else if (shipment.mayReport)
          const Notice('لا توجد أسباب متاحة لهذه الشحنة حالياً.'),
      ],
    );
  }
}

class _Previous extends StatefulWidget {
  const _Previous(this.tickets);
  final List<OwnTicketRow> tickets;
  @override
  State<_Previous> createState() => _PreviousState();
}

class _PreviousState extends State<_Previous> {
  bool _all = false;
  @override
  Widget build(BuildContext context) => AppCard.rows([
    const LineRow(title: 'طلبات هذه الشحنة', note: 'تابع طلبك المفتوح من هنا قبل إرسال طلب جديد.'),
    for (final ticket in widget.tickets.take(_all ? widget.tickets.length : 1)) TicketRow(ticket),
    if (widget.tickets.length > 1)
      LineRow(
        title: _all ? 'عرض أول طلب فقط' : 'عرض بقية الطلبات الأخيرة',
        onTap: () => setState(() => _all = !_all),
      ),
  ]);
}

class _Details extends ConsumerStatefulWidget {
  const _Details({super.key, required this.shipment, required this.kind, required this.onBack});
  final OwnShipment shipment;
  final OwnProblem kind;
  final VoidCallback onBack;

  @override
  ConsumerState<_Details> createState() => _DetailsState();
}

class _DetailsState extends ConsumerState<_Details> with Submitting, Reporting, TakingPhotos {
  final _text = TextEditingController();

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _back() {
    if (!isBusy) widget.onBack();
  }

  Future<void> _send(OwnProblem kind) async {
    final sent = await report(
      kind,
      number: widget.shipment.number,
      verify: widget.shipment,
      text: _text.text,
      photoIds: kind.photosNeeded > 0 ? [...sentPhotos.keys] : const [],
    );
    if (mounted && sent != null) openSent(context, sent);
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) => didPop ? null : _back(),
    child: _details(widget.kind, widget.shipment.recipientName ?? widget.shipment.number),
  );

  Widget _details(OwnProblem kind, String name) {
    final missing = kind.photosNeeded - sentPhotos.length;
    final needsText = kind == OwnProblem.other || kind == OwnProblem.wrongLine;
    return AppScreen(
      title: kind.label,
      subtitle: name,
      onBack: _back,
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
            onPressed: needsText && _text.text.trim().isEmpty ? null : () => _send(kind),
          ),
      ],
      children: [
        if (kind.photosNeeded > 0) ...[
          _PhotoGuide(kind: kind, uploaded: sentPhotos.length),
          LayoutBuilder(
            builder: (context, room) {
              final side = (room.maxWidth - 10) / 2;
              return SentPhotos(
                sentPhotos,
                side: side,
                onRemove: removePhoto,
                next: missing > 0 && !isBusy ? _NextPhoto(side, onTap: takePhoto) : null,
              );
            },
          ),
          if (missing > 0 && !isBusy)
            FromLibrary(takePhoto)
          else if (sentPhotos.length < mostPhotos && !isBusy)
            AppButton(
              'أضف صورة أخرى',
              icon: LucideIcons.camera,
              kind: ButtonKind.quiet,
              isSmall: true,
              onPressed: takePhoto,
            ),
          ...photoNotices,
        ] else
          ?failureNotice,
        if (kind == OwnProblem.other && _text.text.isEmpty)
          for (final prompt in _prompts(widget.shipment.place))
            AppButton(
              prompt,
              kind: ButtonKind.plain,
              isSmall: true,
              onPressed: () => setState(() {
                _text.value = TextEditingValue(
                  text: prompt,
                  selection: TextSelection.collapsed(offset: prompt.length),
                );
              }),
            ),
        AppField(
          switch (kind) {
            OwnProblem.other => 'اكتب طلبك للدعم',
            OwnProblem.wrongLine => 'كم الصحيح، ولماذا؟',
            _ => 'أضف شرحاً، اختياري',
          },
          key: ValueKey(kind),
          controller: _text,
          lines: 3,
          error: errorOf('text'),
          onChanged: needsText ? (_) => setState(() {}) : null,
        ),
        Text(
          needsText
              ? 'رقم الشحنة مرفق تلقائياً. اكتب فقط ما تريد مراجعته.'
              : 'عندنا القيمة المعلنة وكل حركات الشحنة. لا تكتبها.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ],
    );
  }
}

class _PhotoGuide extends StatelessWidget {
  const _PhotoGuide({required this.kind, required this.uploaded});
  final OwnProblem kind;
  final int uploaded;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final complete = uploaded >= kind.photosNeeded;
    final hint = complete
        ? 'راجع الصور ثم أرسل المشكلة.'
        : kind.photosNeeded == 1
        ? 'صوّر ما وصلك بوضوح ومن دون بيانات الزبون.'
        : uploaded == 0
        ? 'ابدأ بالعلبة من الخارج من دون إظهار بيانات الزبون.'
        : 'أضف صورة واضحة للقطعة أو محتويات العلبة.';
    return AppCard(
      tone: complete ? CardTone.good : CardTone.plain,
      spacing: 8,
      children: [
        Row(
          spacing: 9,
          children: [
            Icon(
              complete ? LucideIcons.circleCheck : LucideIcons.camera,
              color: complete ? palette.good : palette.link,
              size: 22,
            ),
            Expanded(child: Text(kind.photosLabel, style: Texts.strong)),
          ],
        ),
        Row(
          spacing: 6,
          children: [
            for (var i = 0; i < kind.photosNeeded; i++)
              Expanded(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: i < uploaded ? palette.good : palette.controlLine,
                    borderRadius: Shape.control,
                  ),
                  child: const SizedBox(height: 5),
                ),
              ),
          ],
        ),
        Semantics(
          liveRegion: true,
          child: Text(
            complete
                ? 'اكتملت الصور المطلوبة'
                : 'الصور المرفوعة: $uploaded من ${kind.photosNeeded}',
            style: Texts.small.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        Text(hint, style: Texts.small.copyWith(color: palette.muted)),
      ],
    );
  }
}

List<String> _prompts(OwnPlace place) => switch (place) {
  OwnPlace.yours => ['متى يمكن تسليم الشحنة للمندوب؟'],
  OwnPlace.arrived => ['أريد مراجعة تفاصيل التسليم.'],
  OwnPlace.back || OwnPlace.ended => ['أريد معرفة سبب عدم التسليم.', 'كيف أستلم الراجع؟'],
  _ => ['متى يُتوقع وصول الشحنة؟', 'أريد مراجعة آخر حركة للشحنة.'],
};

/// مكان الصورة المطلوبة بين ما وصل
class _NextPhoto extends StatelessWidget {
  const _NextPhoto(this.side, {required this.onTap});
  final double side;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Semantics(
      button: true,
      label: 'صورة مطلوبة',
      child: Material(
        color: palette.goldWash,
        borderRadius: Shape.control,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox.square(
            dimension: side,
            child: Icon(LucideIcons.camera, size: 30, color: palette.goldText),
          ),
        ),
      ),
    );
  }
}
