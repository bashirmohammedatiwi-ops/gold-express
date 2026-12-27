import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import 'customer_score.dart';
import 'known_customers.dart';
import 'order_row.dart';
import 'shipment_data.dart';
import 'shipment_form.dart';

/// ما نعرفه عن صاحب الرقم. null إذا كان القسم مطفأً أو انقطع الاتصال، والكتابة باليد لا تنتظره.
/// كل رقم وجوابه، فجواب متأخر لرقم سابق لا يظهر
final customerLookupProvider = FutureProvider.autoDispose.family<CustomerLookup?, String>((
  ref,
  phone,
) async {
  ref.watch(workplaceProvider);
  try {
    final found = await ref.read(apiProvider).post('/merchant-app/customer-lookups', {
      'phone': phone,
    });
    return CustomerLookup.fromJson(found);
  } on ApiFailure catch (failure) {
    if (failure.status != 0) return null;
    final kept = ref.read(knownCustomersProvider.notifier).of(phone);
    return kept == null ? null : await _fromKept(ref, kept);
  }
});

/// بلا إنترنت: زبونه من ذاكرة التطبيق، وبلا درجة لأنها قد تغيرت
Future<CustomerLookup> _fromKept(Ref ref, RecentCustomer kept) async {
  final areas = await ref.read(areasProvider.future);
  return CustomerLookup(
    id: null,
    outcome: LookupOutcome.own,
    score: null,
    suggestion: CustomerLookupSuggestion(
      governorate: kept.governorate,
      areaName: areas.where((one) => one.id == kept.areaId).firstOrNull?.name,
      wasDelivered: kept.wasDelivered,
    ),
  );
}

/// ينتظر قرار الموظف في اقتراحه، أو ينتظر الجواب نفسه
bool isCustomerAsked(WidgetRef ref, ShipmentForm form) {
  final answer = ref.watch(customerLookupProvider(form.phone.text));
  return answer.isLoading ||
      switch (form.known) {
        null => answer.value?.suggestion != null,
        final many => many.length > 1 && form.used == null,
      };
}

/// درجته وحدها، تحت الحقول
class CustomerScoreCard extends ConsumerWidget {
  const CustomerScoreCard(this.form, {super.key});
  final ShipmentForm form;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lookup = ref.watch(customerLookupProvider(form.phone.text)).value;
    final score = lookup?.score;
    // قبل قراره هي في بطاقة الاقتراح، وفوق قائمة العناوين
    final isAbove = switch (form.known) {
      null => lookup?.suggestion != null,
      final many => many.length > 1,
    };
    if (score == null || isAbove) return const SizedBox.shrink();
    return AppCard(children: [CustomerScore(score)]);
  }
}

/// درجته واقتراح عنوانه: المنطقة ظاهرة والباقي مغطى، ولا يمتلئ شيء قبل الضغطة
class CustomerCard extends ConsumerStatefulWidget {
  const CustomerCard(this.form, {super.key, required this.onFilled, required this.onWrite});
  final ShipmentForm form;

  /// امتلأت بياناته بموافقة الموظف
  final VoidCallback onFilled;

  /// يكتبها بيده
  final VoidCallback onWrite;

  @override
  ConsumerState<CustomerCard> createState() => _CustomerCardState();
}

class _CustomerCardState extends ConsumerState<CustomerCard> with Submitting {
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

  void _writeByHand() {
    widget.form.isByHand = true;
    widget.onWrite();
  }

  Widget get _byHand => AppButton(
    'أكتب عنواناً آخر',
    icon: LucideIcons.pencil,
    kind: ButtonKind.plain,
    onPressed: isBusy ? null : _writeByHand,
  );

  @override
  Widget build(BuildContext context) {
    final answer = ref.watch(customerLookupProvider(widget.form.phone.text));
    if (answer.isLoading && !widget.form.showsFields) return _asking();
    final lookup = answer.value;
    return switch ((lookup, widget.form.known)) {
      (_, final many?) when many.length > 1 => _choices(many, lookup?.score),
      (_, [_]) => Notice(switch (widget.form.customerProblem) {
        null => 'امتلأت من طلباته السابقة. راجعها معه قبل الحفظ',
        final missing => 'امتلأ عنوانه من طلباته السابقة. $missing',
      }, tone: Tone.good),
      (_, []) => const Notice('لم يعد عنوانه متوفراً. اكتبه بيدك'),
      (CustomerLookup(:final id, :final suggestion?, :final outcome), null) => _suggestion(
        suggestion,
        lookup?.score,
        isMine: outcome == LookupOutcome.own,
        onAccept: () => _accept(id),
      ),
      _ => const SizedBox.shrink(),
    };
  }

  /// لا ينتظر الجواب من يريد أن يكتب
  Widget _asking() => AppCard(
    spacing: 14,
    children: [
      Text('نبحث عن طلباته السابقة…', style: TextStyle(color: context.palette.muted)),
      _byHand,
    ],
  );

  Widget _suggestion(
    CustomerLookupSuggestion found,
    CustomerLookupScore? score, {
    required bool isMine,
    required VoidCallback onAccept,
  }) => AppCard(
    spacing: 14,
    children: [
      if (score != null) ...[CustomerScore(score), const Divider(height: 1)],
      Row(
        spacing: 10,
        children: [
          Expanded(
            child: Text(switch (found.areaName) {
              final area? => placeText(found.governorate, area),
              null => found.governorate.label,
            }, style: Texts.strong),
          ),
          Pill(isMine ? 'من زبائنك' : 'زبون مسجل عندنا'),
        ],
      ),
      const _Hidden(),
      if (!found.wasDelivered) const Text('لم يُسلَّم إليه بعد', style: Texts.small),
      ?failureNotice,
      AppButton(
        isMine ? 'استعمل بياناته' : 'استعمل عنوانه',
        icon: LucideIcons.check,
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: onAccept,
      ),
      if (!widget.form.showsFields) _byHand,
    ],
  );

  /// كل عنوان بمنطقته حتى يُختار. وما اختير تمتلئ به الحقول، فلا يُكتب شارعه هنا
  Widget _choices(List<CustomerAddress> addresses, CustomerLookupScore? score) {
    final areas = ref.watch(areasProvider).value ?? const [];
    final rows = AppCard.rows([
      for (final address in addresses)
        LineRow(
          title: address.name ?? 'بلا اسم',
          detail: switch (areas.where((one) => one.id == address.areaId).firstOrNull) {
            final area? => placeText(address.governorate, area.name),
            null => address.governorate.label,
          },
          note: address.wasDelivered ? null : 'لم يُسلَّم إليه بعد',
          aside: Icon(
            address == widget.form.used ? LucideIcons.circleCheck : LucideIcons.circle,
            color: context.palette.link,
          ),
          onTap: () {
            widget.form.fill(address, areas);
            widget.onFilled();
          },
        ),
    ]);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        if (score != null) AppCard(children: [CustomerScore(score)]),
        SectionTitle(
          'على هذا الرقم ${addresses.length == 2 ? 'اثنان' : addresses.length} من زبائنك',
        ),
        rows,
        if (!widget.form.showsFields) _byHand,
      ],
    );
  }
}

/// مكان باقي العنوان، وهو لم يصل الهاتف بعد
class _Hidden extends StatelessWidget {
  const _Hidden();

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'باقي العنوان مخفي حتى توافق',
    child: Row(
      spacing: 8,
      children: [
        Icon(LucideIcons.eyeOff, size: 18, color: context.palette.muted),
        for (final width in const [74.0, 46.0, 92.0])
          DecoratedBox(
            decoration: BoxDecoration(
              color: context.palette.line,
              borderRadius: context.shape.pill,
            ),
            child: SizedBox(width: width, height: 12),
          ),
      ],
    ),
  );
}
