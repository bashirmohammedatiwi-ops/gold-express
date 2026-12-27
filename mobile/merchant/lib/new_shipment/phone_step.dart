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
    // في الهاتف القصير تأخذ لوحة الأرقام مكان اللصق وما أدخله، فلهما زران
    final isShort = isShortPhone(context);
    final mayFinish = saved.isNotEmpty && ref.watch(nowProvider).can(MemberPower.shipmentsHandover);
    final done = AppButton('أنهيت (${saved.length})', kind: ButtonKind.plain, onPressed: onDone);
    return StepFrame(
      at: 0,
      subtitle: switch ((stores, isShort ? 0 : saved.length)) {
        ([final only], 0) => only.name,
        ([final only], final count) => '${only.name}، أدخلت الآن: $count',
        (_, 0) => null,
        (_, final count) => 'أدخلت الآن: $count',
      },
      onBack: onBack,
      actions: [if (isShort && saved.isNotEmpty) _SavedCount(saved)],
      footer: [
        if (form.isPhoneReady)
          AppButton(
            asksStore ? 'اختر المتجر أولاً' : 'التالي',
            kind: ButtonKind.gold,
            onPressed: asksStore ? null : onNext,
          ),
        if (isShort && !form.isPhoneReady)
          Row(
            spacing: 10,
            children: [
              Expanded(
                child: AppButton(
                  'الصق رسالة',
                  kind: ButtonKind.plain,
                  icon: LucideIcons.clipboardPaste,
                  onPressed: onPaste,
                ),
              ),
              Expanded(child: mayFinish ? done : const _ExcelButton('ملف Excel')),
            ],
          )
        else if (mayFinish)
          done
        else if (!form.isPhoneReady)
          const _ExcelButton('عندي ملف Excel'),
      ],
      children: [
        if (stores.length > 1)
          ChoiceChips(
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
        if (saved.isNotEmpty && !isShort) _Saved(saved),
      ],
    );
  }
}

void _openUploads(BuildContext context) => context.go('/uploads');

class _ExcelButton extends StatelessWidget {
  const _ExcelButton(this.label);
  final String label;

  @override
  Widget build(BuildContext context) => AppButton(
    label,
    kind: ButtonKind.plain,
    icon: LucideIcons.fileSpreadsheet,
    onPressed: () => _openUploads(context),
  );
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

/// عددها في رأس الهاتف القصير، وضغطته تفتحها
class _SavedCount extends StatelessWidget {
  const _SavedCount(this.saved);
  final List<OwnShipment> saved;

  @override
  Widget build(BuildContext context) => TextButton(
    style: TextButton.styleFrom(
      backgroundColor: Ground.veil,
      foregroundColor: Palette.onHero,
      minimumSize: const Size(46, 46),
      shape: RoundedRectangleBorder(borderRadius: context.shape.control),
    ),
    onPressed: () => showSheet<void>(context, title: 'ما أدخلته الآن', child: _Saved(saved)),
    child: Text('أدخلت ${saved.length}', style: Texts.strong),
  );
}

/// آخر ما أدخله، ليراجعه قبل أن ينهي. وزر الأسفل صار «أنهيت»، فينتقل الملف إلى هنا
class _Saved extends StatelessWidget {
  const _Saved(this.saved);
  final List<OwnShipment> saved;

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
      onTap: () => _openUploads(context),
    ),
  ]);
}
