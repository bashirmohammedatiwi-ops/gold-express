import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/copied_phone.dart';
import '../shipments/kept_shipments.dart';
import '../shipments/shipment_form.dart';
import 'blank_label_step.dart';
import 'kept_card.dart';
import 'saved_step.dart';
import 'step_frame.dart';

/// قد تتغيّر المتاجر المسموحة أثناء دفعة الإدخال نفسها.
bool canShowEntry(MemberNow member, OwnShipment order) =>
    member.can(MemberPower.shipmentsRead) &&
    (member.governorates.isEmpty || member.governorates.contains(order.governorate)) &&
    (member.allStores ||
        (order.storeId == null
            ? member.stores.isEmpty
            : member.stores.any((store) => store.id == order.storeId)));

/// أول الخطوات: هاتف الزبون بلوحة كبيرة، أو رسالته كلها. وتحتها ما أدخله الآن
class PhoneStep extends ConsumerWidget {
  const PhoneStep(
    this.form, {
    super.key,
    required this.stores,
    required this.saved,
    required this.label,
    required this.onLabel,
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
  final CheckedLabel? label;
  final VoidCallback? onLabel;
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

  Future<void> _pastePhone(BuildContext context) async {
    final before = form.phone.text;
    final store = form.storeId;
    ClipboardData? data;
    try {
      data = await Clipboard.getData(Clipboard.kTextPlain);
    } on PlatformException {
      if (context.mounted) showToast(context, 'تعذّر فتح الحافظة. اكتب الرقم بلوحة الأرقام.');
      return;
    }
    // لا نستبدل ما كُتب أثناء انتظار الحافظة أو بعد الانتقال لشحنة أخرى.
    if (!context.mounted ||
        ModalRoute.of(context)?.isCurrent != true ||
        !TickerMode.valuesOf(context).enabled ||
        form.phone.text != before ||
        form.storeId != store) {
      return;
    }
    final phone = copiedPhone(data?.text ?? '');
    if (phone == null) {
      showToast(context, 'انسخ رقم هاتف واحداً. للنص الكامل اختر لصق رسالة الزبون.');
      return;
    }
    form.phone.text = phone;
    onTyped();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asksStore = stores.length > 1 && form.storeId == null;
    // في الهاتف القصير تأخذ لوحة الأرقام مكان اللصق وما أدخله، فلهما زران
    final isShort = isShortPhone(context);
    final now = ref.watch(nowProvider);
    final readyLabel = label;
    void chooseLabel() {
      if (!asksStore && !canUseBlank(now, form.storeId)) {
        showToast(context, 'اختر المتجر أولاً');
        return;
      }
      onLabel?.call();
    }

    final mayFinish = saved.isNotEmpty && now.can(MemberPower.shipmentsHandover);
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
      actions: [
        HeaderAction(LucideIcons.clipboardPaste, 'الصق رقم الهاتف', () => _pastePhone(context)),
        if (isShort && saved.isNotEmpty && now.can(MemberPower.shipmentsRead))
          _SavedCount(saved, now.memberId),
      ],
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
        if (readyLabel != null)
          Notice(
            'ملصق جاهز · ${readyLabel.number} · ${labelStore(now, readyLabel.storeId)}',
            action: HeaderAction(LucideIcons.x, 'إزالة الملصق', onLabel),
          )
        else if (stores.length > 1)
          ChoiceChips(
            options: [for (final store in stores) (store.id, store.name)],
            chosen: form.storeId,
            onChoose: onStore,
          ),
        Row(
          spacing: 8,
          children: [
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onLongPress: () => _pastePhone(context),
                child: _Number(form.phone.text, problem: error ?? form.phoneProblem),
              ),
            ),
            if (isShort && readyLabel == null && onLabel != null)
              HeaderAction(LucideIcons.scanBarcode, 'ملصق جاهز', chooseLabel),
          ],
        ),
        if (!isShort)
          if (readyLabel == null && onLabel != null)
            Row(
              spacing: 8,
              children: [
                Expanded(
                  child: AppButton('الصق رسالة الزبون', onPressed: onPaste, kind: ButtonKind.plain),
                ),
                Expanded(
                  child: AppButton(
                    'ملصق جاهز',
                    onPressed: chooseLabel,
                    kind: ButtonKind.plain,
                    icon: LucideIcons.scanBarcode,
                  ),
                ),
              ],
            )
          else
            _PasteRow(onPaste),
        TypingPad(
          form.phone,
          roomy: true,
          format: _format,
          onChanged: onTyped,
          onPaste: () => _pastePhone(context),
        ),
        if (readyLabel == null) KeptCard(onFix: onFix),
        if (saved.isNotEmpty && !isShort && now.can(MemberPower.shipmentsRead))
          _Saved(saved, now.memberId),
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
        borderRadius: Shape.card,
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
  const _SavedCount(this.saved, this.memberId);
  final int memberId;
  final List<OwnShipment> saved;

  @override
  Widget build(BuildContext context) => HeaderWord(
    'أدخلت ${saved.length}',
    () => showSheet<void>(context, title: 'ما أدخلته الآن', child: _Saved(saved, memberId)),
  );
}

/// آخر ما أدخله، ليراجعه قبل أن ينهي. وزر الأسفل صار «أنهيت»، فينتقل الملف إلى هنا
class _Saved extends ConsumerWidget {
  const _Saved(this.saved, this.memberId);
  final List<OwnShipment> saved;
  final int memberId;

  static const _most = 3;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (now.memberId != memberId || !now.can(MemberPower.shipmentsRead)) {
      return const SizedBox.shrink();
    }
    final recent = saved.where((shipment) => canShowEntry(now, shipment)).take(_most);
    return AppCard.rows([
      LineRow(title: 'أدخلتها الآن', aside: Text(formatNumber(saved.length))),
      for (final shipment in recent) SavedItem(shipment),
      LineRow(
        title: 'عندي ملف Excel',
        mark: const DiamondIcon(LucideIcons.fileSpreadsheet),
        onTap: () => _openUploads(context),
      ),
    ]);
  }
}
