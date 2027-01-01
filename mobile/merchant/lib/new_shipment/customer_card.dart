import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/area_field.dart';
import '../shipments/copied_phone.dart';
import '../shipments/form_fields.dart';
import '../shipments/known_customers.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';
import 'known_customer.dart';

/// لمن الطلب: هاتفه أولاً، فإن عرفناه امتلأ الباقي بضغطة
class CustomerCard extends ConsumerWidget {
  const CustomerCard(
    this.form, {
    super.key,
    required this.errorOf,
    required this.spot,
    required this.onChanged,
    this.looksUp = true,
    this.recent = const [],
  });
  final ShipmentForm form;
  final ErrorOf errorOf;
  final Spot spot;
  final VoidCallback onChanged;

  /// لطلب جديد. المحفوظ نعرف زبونه
  final bool looksUp;

  /// ما أدخله الآن، ومنه آخر مناطقه
  final Iterable<OwnShipment> recent;

  void _typed() {
    form.dropOldCustomer();
    onChanged();
  }

  Future<void> _paste(BuildContext context) async {
    final before = form.phone.text;
    ClipboardData? data;
    try {
      data = await Clipboard.getData(Clipboard.kTextPlain);
    } on PlatformException {
      if (context.mounted) showToast(context, 'تعذّر فتح الحافظة. اكتب الرقم بيدك.');
      return;
    }
    // لا نستبدل ما كُتب أثناء انتظار الحافظة، ولا رقماً في طلب غيره
    if (!context.mounted ||
        ModalRoute.of(context)?.isCurrent != true ||
        !TickerMode.valuesOf(context).enabled ||
        form.phone.text != before) {
      return;
    }
    final phone = copiedPhone(data?.text ?? '');
    if (phone == null) {
      showToast(context, 'انسخ رقماً واحداً. وللرسالة كلها اختر «ألصق رسالة الزبون».');
      return;
    }
    form.phone.text = phone;
    _typed();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final areas = ref.watch(areasProvider).value ?? const <OwnArea>[];
    final customers = ref.watch(knownCustomersProvider).value ?? const <RecentCustomer>[];
    final near = nearGovernorates(areas, customers, form.governorate);
    final governorate = form.governorate ?? near.firstOrNull;
    final shortcuts = form.area == null ? recentAreas(recent, areas) : const <OwnArea>[];
    return AppCard(
      spacing: 14,
      children: [
        const Text('الزبون', style: Texts.title),
        spot(
          'recipientPhone',
          AppField(
            'هاتف الزبون',
            controller: form.phone,
            kind: FieldKind.phone,
            error: errorOf('recipientPhone') ?? form.phoneProblem,
            onChanged: (_) => _typed(),
            action: IconButton(
              tooltip: 'الصق رقم الهاتف',
              icon: const Icon(LucideIcons.clipboardPaste, size: 20),
              onPressed: () => _paste(context),
            ),
          ),
        ),
        if (looksUp && form.isPhoneReady)
          KnownCustomer(form, key: ValueKey(form.phone.text), onChanged: onChanged),
        spot(
          'recipientName',
          AppField(
            'اسم الزبون',
            controller: form.name,
            error: errorOf('recipientName'),
            onChanged: (_) => onChanged(),
          ),
        ),
        if (near.isNotEmpty)
          Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 6,
            children: [
              Text('المحافظة', style: Texts.body.copyWith(fontWeight: FontWeight.w600)),
              ChoiceChips<Governorate?>(
                wraps: true,
                options: [
                  for (final one in near) (one, one.label),
                  if (areas.any((area) => !near.contains(area.governorate))) (null, 'غيرها'),
                ],
                chosen: governorate,
                onChoose: (one) async {
                  final next = one ?? await _another(context, areas);
                  if (next == null || !context.mounted) return;
                  form.governorate = next;
                  onChanged();
                },
              ),
            ],
          ),
        spot(
          'areaId',
          AreaField(
            area: form.area,
            governorate: governorate,
            error: errorOf('areaId'),
            onChosen: (area) {
              form.area = area;
              onChanged();
            },
          ),
        ),
        if (shortcuts.isNotEmpty)
          Wrap(
            spacing: 8,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              const Text('آخر مناطقك:', style: Texts.small),
              for (final area in shortcuts)
                AppButton(
                  areaText(area),
                  isSmall: true,
                  kind: ButtonKind.plain,
                  onPressed: () {
                    form.area = area;
                    onChanged();
                  },
                ),
            ],
          ),
        spot(
          'address',
          AppField(
            'أقرب نقطة دالة',
            controller: form.address,
            error: errorOf('address'),
            hint: 'مثل: قرب جامع الرشيد، الباب الأخضر',
            onChanged: (_) => onChanged(),
          ),
        ),
      ],
    );
  }

  Future<Governorate?> _another(BuildContext context, List<OwnArea> areas) =>
      showSheet<Governorate>(
        context,
        title: 'المحافظة',
        child: Builder(
          builder: (sheet) => Column(
            children: [
              for (final one in {for (final area in areas) area.governorate})
                LineRow(title: one.label, onTap: () => Navigator.pop(sheet, one)),
            ],
          ),
        ),
      );
}

/// محافظته أولاً، ثم أكثر ما يرسل إليه، ومعها ما اختاره. قائمة المناطق تأتي ومحافظته أولها
List<Governorate> nearGovernorates(
  List<OwnArea> areas,
  List<RecentCustomer> customers,
  Governorate? chosen,
) {
  final served = {for (final area in areas) area.governorate};
  final counts = <Governorate, int>{};
  for (final one in customers) {
    counts.update(one.governorate, (count) => count + 1, ifAbsent: () => 1);
  }
  final often = counts.keys.where(served.contains).toList()
    ..sort((a, b) => counts[b]!.compareTo(counts[a]!));
  final near = {...served.take(1), ...often, ...served}.take(3).toSet();
  return [...near, if (chosen != null && !near.contains(chosen)) chosen];
}

/// آخر ثلاث مناطق متاحة مما أُدخل الآن، دون نسخ العناوين أو حفظ سجل آخر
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
