import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../shipments/customer_lookup.dart';
import '../shipments/known_customers.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';
import 'customer_score.dart';
import 'step_frame.dart';

/// صاحب الرقم كما نعرفه: درجته ومنطقته. لا يمتلئ شيء قبل الضغطة
class KnownStep extends ConsumerStatefulWidget {
  const KnownStep(
    this.form, {
    super.key,
    required this.onFilled,
    required this.onWrite,
    required this.onBack,
  });
  final ShipmentForm form;

  /// امتلأت بياناته بموافقة الموظف
  final VoidCallback onFilled;

  /// يكتبها بيده
  final VoidCallback onWrite;
  final VoidCallback onBack;

  @override
  ConsumerState<KnownStep> createState() => _KnownStepState();
}

class _KnownStepState extends ConsumerState<KnownStep> with Submitting {
  /// [lookupId] فارغ لما جاء من ذاكرة التطبيق بلا إنترنت
  Future<void> _accept(String? lookupId) async {
    final isAccepted = await submit(() async {
      final areas = await ref.read(areasProvider.future);
      final found = lookupId == null ? _kept() : await _ask(lookupId);
      // غيّر الرقم قبل أن يصل الجواب، فالجواب ليس لزبونه
      if (mounted) widget.form.know(found, areas);
    });
    if (mounted && isAccepted) widget.onFilled();
  }

  Future<List<CustomerAddress>> _ask(String lookupId) async {
    final found = await ref.read(apiProvider).postList(
      '/merchant-app/customer-lookups/$lookupId/acceptance',
      {'phone': widget.form.phone.text},
    );
    return found.map(CustomerAddress.fromJson).toList();
  }

  List<CustomerAddress> _kept() => [
    if (ref.read(knownCustomersProvider.notifier).of(widget.form.phone.text) case final kept?)
      CustomerAddress(
        name: kept.name,
        phone2: kept.phone2,
        governorate: kept.governorate,
        areaId: kept.areaId,
        address: kept.address,
        wasDelivered: kept.wasDelivered,
      ),
  ];

  void _writeAnother() {
    widget.form.dropFilled();
    widget.onWrite();
  }

  @override
  Widget build(BuildContext context) {
    final lookup = ref.watch(customerLookupProvider(widget.form.phone.text)).value;
    return switch ((widget.form.known, lookup)) {
      (final many?, _) => _choices(many),
      (_, CustomerLookup(:final suggestion?)) => _suggestion(lookup!, suggestion),
      _ => _asking(),
    };
  }

  AppButton _byHand(String label, IconData icon, VoidCallback onPressed) =>
      AppButton(label, icon: icon, kind: ButtonKind.plain, onPressed: isBusy ? null : onPressed);

  Widget get _phone => Text(
    formatPhone(widget.form.phone.text),
    textDirection: TextDirection.ltr,
    textAlign: TextAlign.right,
    style: Texts.figure.copyWith(fontSize: 26),
  );

  /// لا ينتظر الجواب من يريد أن يكتب
  Widget _asking() => StepFrame(
    at: 1,
    onBack: widget.onBack,
    footer: [_byHand('أكتب عنوانه', LucideIcons.pencil, widget.onWrite)],
    children: [
      AppCard(
        children: [
          _phone,
          Text('نبحث عن طلباته السابقة…', style: Texts.body.copyWith(color: context.palette.muted)),
        ],
      ),
    ],
  );

  Widget _suggestion(CustomerLookup lookup, CustomerLookupSuggestion found) {
    final isMine = lookup.outcome == LookupOutcome.own;
    return StepFrame(
      at: 1,
      onBack: widget.onBack,
      footer: [
        ?failureNotice,
        AppButton(
          isMine ? 'استعمل بياناته' : 'استعمل عنوانه',
          icon: LucideIcons.check,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: () => _accept(lookup.id),
        ),
        _byHand('أكتب عنواناً آخر', LucideIcons.pencil, widget.onWrite),
      ],
      children: [
        Ticket(
          stub: _Place(found, isMine: isMine),
          children: [
            _phone,
            if (lookup.score case final score?) ...[
              const SizedBox(height: 12),
              CustomerScore(score),
            ],
          ],
        ),
      ],
    );
  }

  /// كل عنوان بمنطقته حتى يُختار. والدرجة للرقم لا لواحد منهم، فلا تُعرض هنا
  Widget _choices(List<CustomerAddress> addresses) {
    final areas = ref.watch(areasProvider).value ?? const [];
    return StepFrame(
      at: 1,
      onBack: widget.onBack,
      footer: [_byHand('زبون غيرهم', LucideIcons.userPlus, _writeAnother)],
      children: [
        SectionTitle(
          'على هذا الرقم ${addresses.length == 2 ? 'اثنان' : addresses.length} من زبائنك',
          isOnHero: true,
        ),
        AppCard.rows([
          for (final address in addresses)
            LineRow(
              title: address.name ?? 'بلا اسم',
              detail: switch (areas.where((one) => one.id == address.areaId).firstOrNull) {
                final area? => placeText(address.governorate, area.name),
                null => address.governorate.label,
              },
              note: address.wasDelivered ? null : 'لم يُسلَّم إليه بعد',
              onTap: () {
                widget.form.fill(address, areas);
                widget.onFilled();
              },
            ),
        ]),
      ],
    );
  }
}

/// المنطقة ظاهرة، وباقي العنوان لم يصل الهاتف بعد
class _Place extends StatelessWidget {
  const _Place(this.found, {required this.isMine});
  final CustomerLookupSuggestion found;
  final bool isMine;

  @override
  Widget build(BuildContext context) => Row(
    spacing: 12,
    children: [
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(placeText(found.governorate, found.areaName), style: Texts.title),
            Text(
              found.wasDelivered ? 'الشارع يظهر بعد موافقتك' : 'لم يُسلَّم إليه بعد',
              style: Texts.small.copyWith(color: context.palette.muted),
            ),
          ],
        ),
      ),
      Pill(isMine ? 'من زبائنك' : 'زبون مسجل عندنا'),
    ],
  );
}
