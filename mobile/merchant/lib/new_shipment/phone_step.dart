import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/kept_shipments.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_form.dart';
import 'kept_card.dart';
import 'step_frame.dart';

/// أول الخطوات: هاتف الزبون بلوحة كبيرة، أو رسالته كلها. وتحتها ما أدخله الآن
class PhoneStep extends ConsumerWidget {
  const PhoneStep(
    this.form, {
    super.key,
    required this.stores,
    required this.saved,
    required this.error,
    required this.onStore,
    required this.onTyped,
    required this.onNext,
    required this.onPaste,
    required this.onFix,
    required this.onDone,
    required this.onBack,
  });
  final ShipmentForm form;
  final List<MemberStore> stores;

  /// ما أدخله الآن، الأحدث أولاً
  final List<OwnShipment> saved;
  final String? error;
  final ValueChanged<int> onStore;
  final VoidCallback onTyped;
  final VoidCallback onNext;
  final VoidCallback onPaste;
  final void Function(KeptShipment kept) onFix;
  final VoidCallback onDone;
  final VoidCallback? onBack;

  static const _format = DigitsOnly(11);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asksStore = stores.length > 1 && form.storeId == null;
    final isShort = isShortPhone(context);
    final mayFinish = saved.isNotEmpty && ref.watch(nowProvider).can(MemberPower.shipmentsHandover);
    return StepFrame(
      at: 0,
      subtitle: switch ((stores, saved.length)) {
        ([final only], 0) => only.name,
        ([final only], final count) => '${only.name}، أدخلت الآن: $count',
        (_, 0) => null,
        (_, final count) => 'أدخلت الآن: $count',
      },
      onBack: onBack,
      actions: [
        // في الهاتف القصير تأخذ لوحة الأرقام مكان سطره
        if (isShort) HeaderAction(LucideIcons.clipboardPaste, 'الصق رسالة الزبون', onPaste),
      ],
      footer: [
        if (form.isPhoneReady)
          AppButton(
            asksStore ? 'اختر المتجر أولاً' : 'التالي',
            kind: ButtonKind.gold,
            onPressed: asksStore ? null : onNext,
          ),
        if (mayFinish)
          AppButton('أنهيت (${saved.length})', kind: ButtonKind.plain, onPressed: onDone)
        else if (!form.isPhoneReady)
          AppButton(
            'عندي ملف Excel',
            kind: ButtonKind.plain,
            icon: LucideIcons.fileSpreadsheet,
            onPressed: () => _openUploads(context),
          ),
      ],
      children: [
        if (stores.length > 1)
          HeaderChoice(
            options: [for (final store in stores) (store.id, store.name)],
            chosen: form.storeId,
            onChoose: onStore,
          ),
        HoldToPaste(
          form.phone,
          format: _format,
          onChanged: onTyped,
          child: _Number(form.phone.text, problem: error ?? form.phoneProblem),
        ),
        if (!isShort) _PasteRow(onPaste),
        TypingPad(form.phone, format: _format, onChanged: onTyped),
        KeptCard(onFix: onFix),
        if (saved.isNotEmpty) _Saved(saved, onUpload: () => _openUploads(context)),
      ],
    );
  }

  static void _openUploads(BuildContext context) => context.go('/uploads');
}

class _Number extends StatelessWidget {
  const _Number(this.phone, {required this.problem});
  final String phone;
  final String? problem;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      children: [
        Text(
          problem ?? 'هاتف الزبون',
          textAlign: TextAlign.center,
          style: Texts.body.copyWith(
            color: problem == null ? Palette.onHeroMuted : Palette.onHero,
            fontWeight: problem == null ? null : FontWeight.w700,
          ),
        ),
        SizedBox(
          height: 56,
          child: FittedBox(
            child: Text(
              // مكانه محجوز قبل أن يُكتب، فلا تنزل اللوحة تحت إصبعه
              phone.isEmpty ? '07' : phone,
              textDirection: TextDirection.ltr,
              semanticsLabel: phone,
              style: Texts.figure.copyWith(
                fontSize: 40,
                letterSpacing: 1.5,
                color: phone.isEmpty ? Palette.onHero.withValues(alpha: 0.35) : Palette.onHero,
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

class _PasteRow extends StatelessWidget {
  const _PasteRow(this.onTap);
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: true,
      child: Material(
        color: Ground.veil,
        borderRadius: context.shape.card,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
            child: Row(
              spacing: 14,
              children: [
                const Icon(LucideIcons.clipboardPaste, size: 24, color: Palette.onHero),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'الصق رسالة الزبون',
                        style: Texts.strong.copyWith(color: Palette.onHero),
                      ),
                      Text(
                        'نقرأ منها الهاتف والعنوان والمبلغ',
                        style: Texts.small.copyWith(color: Palette.onHeroMuted),
                      ),
                    ],
                  ),
                ),
                const Icon(LucideIcons.chevronLeft, size: 22, color: Palette.onHero),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// آخر ما أدخله، ليراجعه قبل أن ينهي
class _Saved extends StatelessWidget {
  const _Saved(this.saved, {required this.onUpload});
  final List<OwnShipment> saved;

  /// زر الأسفل صار «أنهيت»، فينتقل الملف إلى هنا
  final VoidCallback onUpload;

  static const _most = 3;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    LineRow(title: 'أدخلتها الآن', aside: Text(formatNumber(saved.length))),
    for (final shipment in saved.take(_most))
      LineRow(
        title: shipment.recipientName ?? shipment.number,
        note: placeText(shipment.governorate, shipment.areaName),
        aside: Text(
          shipment.codAmount == 0 ? 'مدفوعة' : formatNumber(shipment.codAmount),
          style: Texts.strong,
        ),
        onTap: () => context.push('/orders/${shipment.number}'),
      ),
    LineRow(
      title: 'عندي ملف Excel',
      mark: const DiamondIcon(LucideIcons.fileSpreadsheet),
      onTap: onUpload,
    ),
  ]);
}
