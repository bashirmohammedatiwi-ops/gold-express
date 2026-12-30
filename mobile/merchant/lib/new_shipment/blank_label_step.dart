import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/blank_labels.dart';
import '../session/me.dart';
import '../shipments/copied_phone.dart';

typedef CheckedLabel = ({String number, int? storeId, int memberId});

bool canUseBlank(MemberNow now, int? storeId) =>
    now.isMerchantActive &&
    !now.isActivating &&
    now.can(MemberPower.shipmentsCreate) &&
    (storeId == null
        ? now.allStores && now.stores.isEmpty
        : now.stores.any((s) => s.id == storeId));

String labelStore(MemberNow now, int? storeId) =>
    now.stores.where((s) => s.id == storeId).firstOrNull?.name ?? now.merchantName;

/// الملصق المطبوع مسبقاً رقم شحنة، لا مرجع التاجر. التحقق لا يحجز الرقم.
class BlankLabelStep extends ConsumerStatefulWidget {
  const BlankLabelStep({
    super.key,
    required this.storeId,
    required this.onChecked,
    required this.onBack,
  });
  final int? storeId;
  final ValueChanged<CheckedLabel> onChecked;
  final VoidCallback onBack;
  @override
  ConsumerState<BlankLabelStep> createState() => _BlankLabelStepState();
}

class _BlankLabelStepState extends ConsumerState<BlankLabelStep> with Submitting {
  final _text = TextEditingController();
  bool _camera = false;
  bool _accepted = false;
  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _check(String value) async {
    final now = ref.read(nowProvider);
    final storeId = widget.storeId;
    if (isBusy || _accepted || !canUseBlank(now, storeId)) return;
    final number = localDigits(value);
    final ok = await submit(() async {
      if (!RegExp(r'^\d{10,16}$').hasMatch(number)) {
        throw const ApiFailure(
          400,
          'invalid_label',
          'اكتب رقم الملصق من 10 إلى 16 رقماً دون أحرف أو شرطات.',
        );
      }
      final data = await ref.read(apiProvider).post('/merchant-app/blank-labels/check', {
        'number': number,
        'storeId': storeId,
      });
      if (data['number'] != number) {
        throw const ApiFailure(409, 'different_label', 'لم يتطابق رقم الملصق. أعد قراءته.');
      }
    });
    if (!mounted || !ok || widget.storeId != storeId) return;
    final current = ref.read(nowProvider);
    if (current.memberId != now.memberId || !canUseBlank(current, storeId)) return;
    _accepted = true;
    widget.onChecked((memberId: now.memberId, storeId: storeId, number: number));
  }

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(nowProvider);
    final allowed = canUseBlank(now, widget.storeId);
    return AppScreen(
      title: 'ملصق جاهز',
      subtitle: allowed ? labelStore(now, widget.storeId) : null,
      onBack: widget.onBack,
      actions: [
        if (allowed && mayIssueLabels(now))
          HeaderAction(
            LucideIcons.printer,
            'إصدار ملصقات فارغة',
            isBusy ? null : () => openBlankLabels(context, ref, widget.storeId),
          ),
      ],
      children: [
        if (!allowed)
          const Notice('اختر متجراً متاحاً أولاً.', tone: Tone.warn)
        else ...[
          const Text(
            'اكتب رقم الملصق الفارغ لهذا المتجر أو امسح رمز QR أو الباركود. نربطه بالشحنة عند حفظها فقط.',
            style: Texts.body,
          ),
          if (_camera)
            LabelReader(
              hint: 'امسح رمز QR أو الباركود على الملصق الفارغ.',
              onRead: (number) async {
                await _check(number);
                if (mounted && failure != null) throw failure!;
                return 'تم التحقق';
              },
            )
          else ...[
            TextField(
              controller: _text,
              enabled: !isBusy,
              textDirection: TextDirection.ltr,
              keyboardType: TextInputType.number,
              textInputAction: TextInputAction.done,
              onSubmitted: _check,
              onChanged: (_) {
                if (failure != null) setState(() => failure = null);
              },
              decoration: const InputDecoration(
                labelText: 'رقم الملصق',
                border: OutlineInputBorder(borderRadius: Shape.control),
              ),
            ),
            if (failure case final problem?)
              Notice(
                problem.fields['number'] ?? problem.fields['storeId'] ?? problem.message,
                tone: Tone.bad,
              ),
            AppButton('تحقّق من الملصق', isBusy: isBusy, onPressed: () => _check(_text.text)),
          ],
          AppButton(
            _camera ? 'اكتب رقم الملصق' : 'امسح بالكاميرا',
            icon: _camera ? LucideIcons.keyboard : LucideIcons.scanBarcode,
            kind: ButtonKind.plain,
            onPressed: isBusy
                ? null
                : () => setState(() {
                    _camera = !_camera;
                    failure = null;
                  }),
          ),
          if (!_camera && mayIssueLabels(now)) ...[
            const Divider(),
            AppCard.rows([
              LineRow(
                title: 'اطبع دفعة جديدة',
                note: 'من 1 إلى 100 ملصق لهذا المتجر',
                mark: const DiamondIcon(LucideIcons.printer),
                onTap: isBusy ? null : () => openBlankLabels(context, ref, widget.storeId),
              ),
              LineRow(
                title: 'دفعاتي السابقة',
                note: 'راجع الرصيد واطبع المتبقي فقط',
                mark: const DiamondIcon(LucideIcons.history),
                onTap: isBusy ? null : () => openLabelHistory(context, ref, widget.storeId),
              ),
            ]),
          ],
        ],
      ],
    );
  }
}
