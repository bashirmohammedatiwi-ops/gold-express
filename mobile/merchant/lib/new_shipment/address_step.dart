import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../shipments/area_field.dart';
import '../shipments/customer_lookup.dart';
import '../shipments/shipment_data.dart';
import '../shipments/form_fields.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_form.dart';
import 'customer_score.dart';
import 'step_frame.dart';

/// اسم الزبون وعنوانه، يكتبهما أو يراجع ما امتلأ
class AddressStep extends ConsumerWidget {
  const AddressStep(
    this.form, {
    super.key,
    required this.recent,
    required this.errorOf,
    required this.failure,
    required this.onChanged,
    required this.onKnown,
    required this.onNext,
    required this.onBack,
  });
  final ShipmentForm form;
  final Iterable<OwnShipment> recent;
  final ErrorOf errorOf;
  final Widget? failure;
  final VoidCallback onChanged;

  /// يفتح ما نعرفه عن الرقم
  final VoidCallback onKnown;
  final VoidCallback onNext;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lookup = ref.watch(customerLookupProvider(form.phone.text)).value;
    final problem = form.customerProblem;
    final known = form.known ?? const [];
    final shortcuts = form.area == null && recent.isNotEmpty
        ? recentAreas(recent, ref.watch(areasProvider).value ?? const [])
        : const <OwnArea>[];
    return StepFrame(
      title: 'العنوان',
      subtitle: formatPhone(form.phone.text),
      at: 1,
      isBlue: false,
      onBack: onBack,
      footer: [
        if (problem != null) Missing(problem),
        AppButton('التالي: المبلغ', onPressed: problem == null ? onNext : null),
      ],
      children: [
        if (form.known != null) ..._fromKnown(problem),
        if (form.known == null)
          if (lookup?.suggestion case final found?)
            AppCard.rows([
              LineRow(
                title: 'له عنوان عندنا',
                note: placeText(found.governorate, found.areaName),
                mark: const DiamondIcon(LucideIcons.mapPin),
                onTap: onKnown,
              ),
            ]),
        if (shortcuts.isNotEmpty)
          AppCard(
            spacing: 8,
            children: [
              const Text('آخر مناطق هذا المتجر', style: Texts.strong),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                children: [
                  for (final area in shortcuts)
                    AppButton(
                      areaText(area),
                      isSmall: true,
                      kind: ButtonKind.plain,
                      icon: LucideIcons.mapPin,
                      onPressed: () {
                        form.area = area;
                        onChanged();
                      },
                    ),
                ],
              ),
            ],
          ),
        CustomerFields(form, errorOf: errorOf, onChanged: onChanged),
        ?failure,
        // الدرجة للرقم. ومع أكثر من زبون عليه لا تخص واحداً منهم
        if (lookup?.score case final score? when known.length < 2)
          AppCard(children: [CustomerScore(score)]),
      ],
    );
  }

  List<Widget> _fromKnown(String? problem) => [
    if (form.known!.isEmpty) const Notice('لم يعد عنوانه متوفراً. اكتبه بيدك'),
    if (form.used != null)
      Notice(
        problem == null
            ? 'امتلأت من طلباته السابقة. راجعها معه قبل الحفظ'
            : 'امتلأ عنوانه من طلباته السابقة. $problem',
        tone: Tone.good,
      ),
    if (form.known!.length > 1)
      AppCard.rows([
        LineRow(
          title: 'زبون آخر على هذا الرقم',
          mark: const DiamondIcon(LucideIcons.users),
          onTap: onKnown,
        ),
      ]),
  ];
}

/// آخر ثلاث مناطق متاحة من الدفعة الحالية، دون نسخ العناوين أو حفظ سجل آخر.
List<OwnArea> recentAreas(Iterable<OwnShipment> recent, List<OwnArea> available) {
  final ids = <int>{};
  final found = <OwnArea>[];
  for (final order in recent) {
    final id = order.areaId;
    if (id == null || !ids.add(id)) continue;
    final area = available.where((area) => area.id == id).firstOrNull;
    if (area != null) found.add(area);
    if (found.length == 3) break;
  }
  return found;
}
