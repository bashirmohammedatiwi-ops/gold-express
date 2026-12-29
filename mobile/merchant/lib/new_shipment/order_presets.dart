import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';

final _presets = FutureProvider.autoDispose.family<OwnOrderPresets, int?>((ref, storeId) async {
  ref.watch(workplaceProvider);
  return OwnOrderPresets.fromJson(
    await ref.read(apiProvider).get('/merchant-app/presets', {
      if (storeId != null) 'storeId': storeId,
    }),
  );
});

/// نقرأ الإعدادات عند فتحها فقط. يظل إدخال طلب عادي ممكناً بلا اتصال.
class OrderPresets extends ConsumerStatefulWidget {
  const OrderPresets(this.form, {super.key, required this.onChanged, required this.error});
  final ShipmentForm form;
  final VoidCallback onChanged;
  final String? error;

  @override
  ConsumerState<OrderPresets> createState() => _OrderPresetsState();
}

class _OrderPresetsState extends ConsumerState<OrderPresets> {
  late bool _open = widget.form.channelId != null || widget.error != null;
  String? _applied;
  ShipmentForm get form => widget.form;

  @override
  Widget build(BuildContext context) {
    final member = ref.watch(nowProvider);
    if (!member.can(MemberPower.shipmentsCreate)) return const SizedBox.shrink();
    final provider = _presets(form.storeId);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        AppButton(
          _open ? 'أغلق النماذج وقناة البيع' : 'النماذج وقناة البيع',
          kind: ButtonKind.plain,
          onPressed: () => setState(() => _open = !_open),
        ),
        if (widget.error case final error?) Missing(error),
        if (form.channelId != null && widget.error != null)
          AppButton(
            'أزل قناة البيع',
            kind: ButtonKind.quiet,
            onPressed: () {
              form.channelId = null;
              widget.onChanged();
            },
          ),
        if (_open)
          Loaded(
            ref.watch(provider),
            onRetry: () => ref.invalidate(provider),
            builder: (data) => Consumer(
              builder: (context, ref, _) => _choices(ref, data, member.can(MemberPower.feeRead)),
            ),
          ),
        if (_applied case final text?) Notice(text, tone: Tone.good),
      ],
    );
  }

  Widget _choices(WidgetRef ref, OwnOrderPresets data, bool seesFee) {
    final templates = data.templates.where(
      (item) => item.storeId == form.storeId && (!item.addsFee || seesFee),
    );
    final channels = data.channels.where((channel) => channel.storeId == form.storeId);
    final area = form.area;
    final quote = area != null && templates.any((item) => item.addsFee)
        ? quoteProvider((storeId: form.storeId, areaId: area.id))
        : null;
    final price = quote == null ? null : ref.watch(quote);
    final fee = price is AsyncData<int> ? price.value : null;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 12,
      children: [
        if (templates.isNotEmpty) ...[
          const Text(
            'النموذج يستبدل المبلغ والمحتوى والقطع والمناولة وقناة البيع. تبقى بيانات الزبون كما هي. راجع قيمة البضاعة بعد الاختيار.',
          ),
          if (price != null && fee == null)
            if (price.hasError)
              Notice(
                'تعذر حساب الأجرة. النماذج التي تحتاجها متوقفة.',
                tone: Tone.warn,
                action: AppButton(
                  'حاول ثانية',
                  isSmall: true,
                  onPressed: () => ref.invalidate(quote!),
                ),
              )
            else
              const Text('نحسب أجرة التوصيل…'),
          AppCard.rows([
            for (final item in templates)
              LineRow(
                title: item.name,
                detail: _amount(item, fee),
                note: [
                  if (item.fragile) 'قابل للكسر',
                  ?item.parcelSize?.label,
                  ?item.description,
                ].join(' · '),
                onTap: item.addsFee && fee == null
                    ? null
                    : () {
                        form.applyTemplate(item, fee: fee);
                        setState(
                          () => _applied = 'طُبّق نموذج ${item.name}. ${_amount(item, fee)}',
                        );
                        widget.onChanged();
                      },
              ),
          ]),
        ],
        if (channels.isNotEmpty || form.channelId != null) ...[
          const Text('قناة البيع', style: Texts.strong),
          ChoiceChips<int?>(
            chosen: form.channelId,
            wraps: true,
            options: [
              (null, 'دون قناة بيع'),
              for (final channel in channels) (channel.id, channel.name),
            ],
            onChoose: (id) {
              form.channelId = id;
              widget.onChanged();
            },
          ),
        ],
        if (templates.isEmpty && channels.isEmpty)
          const Text('لا نماذج أو قنوات بيع لهذا المتجر. يمكنك إكمال الطلب يدوياً.'),
      ],
    );
  }

  String _amount(OwnOrderTemplate item, int? fee) {
    if (item.codAmount == 0) return 'الشحنة مدفوعة';
    final price = formatNumber(item.codAmount);
    if (!item.addsFee) return 'من الزبون $price د.ع مع التوصيل';
    if (fee == null) return 'ثمن البضاعة $price د.ع قبل التوصيل';
    return 'ثمن البضاعة $price وأجرة التوصيل ${formatNumber(fee)}. من الزبون ${formatNumber(item.codAmount + fee)} د.ع';
  }
}
