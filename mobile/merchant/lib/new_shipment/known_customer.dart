import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../shipments/customer_lookup.dart';
import '../shipments/known_customers.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';
import 'customer_score.dart';

/// صاحب الرقم كما نعرفه، تحت رقمه مباشرة. لا يمتلئ شيء قبل الضغطة، ولا ينتظره من يكتب بيده
class KnownCustomer extends ConsumerStatefulWidget {
  const KnownCustomer(this.form, {super.key, required this.onChanged});
  final ShipmentForm form;
  final VoidCallback onChanged;

  @override
  ConsumerState<KnownCustomer> createState() => _KnownCustomerState();
}

class _KnownCustomerState extends ConsumerState<KnownCustomer> with Submitting {
  ShipmentForm get _form => widget.form;

  /// اختار واحداً ثم أراد غيره
  bool _isPicking = false;

  /// [lookupId] فارغ لما جاء من ذاكرة التطبيق بلا إنترنت
  Future<void> _accept(String? lookupId) async {
    final phone = _form.phone.text;
    final isAccepted = await submit(() async {
      final areas = await ref.read(areasProvider.future);
      final found = lookupId == null ? _kept() : await _ask(lookupId);
      // غيّر الرقم قبل أن يصل الجواب، فالجواب ليس لزبونه
      if (mounted && _form.phone.text == phone) _form.know(found, areas);
    });
    if (mounted && isAccepted) widget.onChanged();
  }

  Future<List<CustomerAddress>> _ask(String lookupId) async {
    final found = await ref.read(apiProvider).postList(
      '/merchant-app/customer-lookups/$lookupId/acceptance',
      {'phone': _form.phone.text},
    );
    return found.map(CustomerAddress.fromJson).toList();
  }

  List<CustomerAddress> _kept() => [
    if (ref.read(knownCustomersProvider.notifier).of(_form.phone.text) case final kept?)
      CustomerAddress(
        name: kept.name,
        phone2: kept.phone2,
        governorate: kept.governorate,
        areaId: kept.areaId,
        address: kept.address,
        wasDelivered: kept.wasDelivered,
      ),
  ];

  @override
  Widget build(BuildContext context) {
    final answer = ref.watch(customerLookupProvider(_form.phone.text));
    if (answer.isLoading) return _line('نبحث عن طلباته السابقة…');
    final lookup = answer.value;
    final known = _form.known;
    if (known == null && lookup?.suggestion == null && lookup?.score == null) {
      // null: القسم مطفأ أو لا إنترنت، فلا نقول إنه جديد ولا نعرف
      return lookup == null ? const SizedBox.shrink() : _line('زبون جديد، لا طلبات سابقة.');
    }
    // الدرجة للرقم. ومع أكثر من زبون عليه لا تخص واحداً منهم
    final score = (known?.length ?? 0) < 2 ? lookup?.score : null;
    return DecoratedBox(
      decoration: BoxDecoration(color: context.palette.panel, borderRadius: Shape.card),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            if (known == null)
              if (lookup?.suggestion case final found?) _place(found, lookup!.outcome),
            if (score != null) CustomerScore(score),
            ?failureNotice,
            ..._action(known, lookup),
          ],
        ),
      ),
    );
  }

  Widget _line(String text) =>
      Text(text, style: Texts.small.copyWith(color: context.palette.muted));

  /// المنطقة ظاهرة، وباقي العنوان لم يصل الهاتف بعد
  Widget _place(CustomerLookupSuggestion found, LookupOutcome outcome) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        outcome == LookupOutcome.own ? 'من زبائنك' : 'زبون مسجل عندنا',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
      Text(placeText(found.governorate, found.areaName), style: Texts.strong),
      if (!found.wasDelivered) _line('لم يُسلَّم إليه بعد'),
    ],
  );

  List<Widget> _action(List<CustomerAddress>? known, CustomerLookup? lookup) => switch (known) {
    null => [
      if (lookup?.suggestion != null)
        AppButton(
          lookup!.outcome == LookupOutcome.own ? 'استعمل اسمه وعنوانه' : 'استعمل عنوانه',
          icon: LucideIcons.check,
          kind: ButtonKind.plain,
          isBusy: isBusy,
          onPressed: () => _accept(lookup.id),
        ),
    ],
    [] => [_line('لم يعد عنوانه متوفراً. اكتبه بيدك.')],
    [_] => [_filled('امتلأت بياناته. راجعها.')],
    final many => [
      if (_form.used != null && !_isPicking) ...[
        _filled('امتلأت بياناته. راجعها.'),
        AppButton(
          'اختر زبوناً غيره على هذا الرقم',
          kind: ButtonKind.quiet,
          onPressed: () => setState(() => _isPicking = true),
        ),
      ] else ...[
        Text(
          'على هذا الرقم ${many.length == 2 ? 'اثنان' : many.length} من زبائنك. لمن الطلب؟',
          style: Texts.strong,
        ),
        AppCard.rows([for (final one in many) _choice(one)]),
      ],
    ],
  };

  Widget _filled(String text) =>
      Text(text, style: Texts.strong.copyWith(color: context.palette.good));

  Widget _choice(CustomerAddress one) {
    final areas = ref.watch(areasProvider).value ?? const <OwnArea>[];
    final area = areas.where((area) => area.id == one.areaId).firstOrNull;
    final isUsed = _form.used == one;
    return LineRow(
      title: one.name ?? 'بلا اسم',
      detail: area == null ? one.governorate.label : placeText(one.governorate, area.name),
      note: one.wasDelivered ? null : 'لم يُسلَّم إليه بعد',
      aside: isUsed
          ? Icon(LucideIcons.check, size: 20, color: context.palette.good, semanticLabel: 'مختار')
          : null,
      onTap: () {
        _form.fill(one, areas);
        _isPicking = false;
        widget.onChanged();
      },
    );
  }
}
