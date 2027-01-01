import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../handovers/handover_data.dart';
import '../session/me.dart';
import '../shipments/pay_lines.dart';
import '../shipments/shipment_data.dart';
import 'label_paper.dart';

/// أكثر ما يُطبع في ملف واحد، كما في السيرفر
const mostLabels = 100;

/// يفتح شاشة الطباعة على هذه الطلبات. true إذا قال إن الملصقات خرجت من الطابعة
Future<bool> openPrint(BuildContext context, List<String> numbers) async =>
    await context.push<bool>('/print?numbers=${numbers.join(',')}') ?? false;

/// الطباعة خطوة لها شاشتها: ماذا يُطبع، وعلى أي ورق، ثم هل خرج؟
/// فتح نافذة الطباعة لا يعني أن الورق خرج، فلا نسجله مطبوعاً حتى يقول هو
class PrintScreen extends ConsumerStatefulWidget {
  const PrintScreen(this.numbers, {super.key});
  final List<String> numbers;

  @override
  ConsumerState<PrintScreen> createState() => _PrintScreenState();
}

class _PrintScreenState extends ConsumerState<PrintScreen> with Submitting {
  bool get _isOne => widget.numbers.length == 1;

  void _back([bool isPrinted = false]) =>
      context.canPop() ? context.pop(isPrinted) : context.go('/');

  Future<void> _open(Future<void> Function(Api, String, Map<String, Object?>) give) async {
    final paper = await ref.read(labelPaperProvider.future);
    final isOpened = await submit(
      () => give(ref.read(apiProvider), '/merchant-app/labels', {
        'numbers': widget.numbers.join(','),
        'paper': paper.code,
      }),
    );
    if (isOpened && mounted) await _askIfOut();
  }

  Future<void> _askIfOut() async {
    final isOut = await showSheet<bool>(
      context,
      title: _isOne ? 'هل خرج الملصق؟' : 'هل خرجت الملصقات كلها؟',
      child: Builder(
        builder: (sheet) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            Text(
              _isOne ? 'بعدها يعرف المندوب أنه جاهز.' : 'نسجلها مطبوعة، فلا نذكّرك بها.',
              style: Texts.body,
            ),
            AppButton(
              _isOne ? 'نعم، طُبع' : 'نعم، طُبعت كلها',
              icon: LucideIcons.check,
              kind: ButtonKind.gold,
              onPressed: () => Navigator.pop(sheet, true),
            ),
            AppButton(
              'لا، لم يخرج بعد',
              kind: ButtonKind.plain,
              onPressed: () => Navigator.pop(sheet, false),
            ),
          ],
        ),
      ),
    );
    if (isOut == true && mounted) await _markPrinted();
  }

  Future<void> _markPrinted() async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/labels/printed', {'numbers': widget.numbers}),
    );
    if (!isDone || !mounted) return;
    refreshReadyShipments(ref);
    showToast(context, _isOne ? 'سجّلنا أن الملصق طُبع' : 'سجّلنا أن الملصقات طُبعت');
    _back(true);
  }

  @override
  Widget build(BuildContext context) {
    final now = ref.watch(nowProvider);
    final numbers = widget.numbers;
    // كما في السيرفر: من يضيف الطلبات أو يسلّمها
    final mayPrint = now.can(MemberPower.shipmentsCreate) || now.can(MemberPower.shipmentsHandover);
    if (numbers.isEmpty || !mayPrint) {
      return AppScreen(
        title: 'طباعة الملصق',
        onBack: _back,
        children: [Notice(mayPrint ? 'لا ملصقات تُطبع الآن.' : 'طباعة الملصقات ليست من عملك.')],
      );
    }
    final first = ref.watch(shipmentProvider(numbers.first));
    return AppScreen(
      title: _isOne ? 'طباعة الملصق' : 'طباعة ${_labels(numbers.length)}',
      subtitle: _isOne ? first.value?.recipientName : 'ملصق لكل طلب',
      onBack: _back,
      footer: [
        AppButton(
          _isOne ? 'اطبع' : 'اطبع (${numbers.length})',
          icon: LucideIcons.printer,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: () => _open(printFile),
        ),
        AppButton(
          'أرسل الملف لمن يطبعه',
          icon: LucideIcons.share2,
          kind: ButtonKind.plain,
          isBusy: isBusy,
          onPressed: () => _open(takeFile),
        ),
      ],
      children: [
        ?failureNotice,
        Loaded(
          first,
          onRetry: () => ref.invalidate(shipmentProvider(numbers.first)),
          builder: (order) => _Label(order, showsAmount: now.seesAmounts),
        ),
        if (!_isOne)
          Text(
            'هذا أولها، وبعده ${_labels(numbers.length - 1)}.',
            textAlign: TextAlign.center,
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
        const PaperChoice(),
        AppButton(
          _isOne ? 'طبعته من قبل' : 'طبعتها من قبل',
          kind: ButtonKind.quiet,
          isBusy: isBusy,
          onPressed: _markPrinted,
        ),
      ],
    );
  }
}

String _labels(int count) => switch (count) {
  1 => 'ملصق واحد',
  2 => 'ملصقين',
  _ when count % 100 >= 3 && count % 100 <= 10 => '$count ملصقات',
  _ => '$count ملصقاً',
};

/// ما على الملصق، ليتأكد أنه هو قبل أن يستهلك ورقة. أبيض في الليل أيضاً لأنه ورق
class _Label extends StatelessWidget {
  const _Label(this.order, {required this.showsAmount});
  final OwnShipment order;
  final bool showsAmount;

  static const _paper = Color(0xFFFFFFFF);
  static const _inkColor = Color(0xFF000000);

  @override
  Widget build(BuildContext context) => Center(
    child: Container(
      constraints: const BoxConstraints(maxWidth: 250),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: _paper,
        border: Border.all(color: context.palette.controlLine),
        borderRadius: Shape.pill,
      ),
      child: DefaultTextStyle(
        style: Texts.small.copyWith(color: _inkColor),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 8,
          children: [
            Text(
              order.governorate.label,
              style: Texts.title.copyWith(color: _inkColor, fontSize: 26),
            ),
            if (order.areaName case final area?)
              Text(area, style: Texts.strong.copyWith(color: _inkColor)),
            const Divider(height: 4, thickness: 2, color: _inkColor),
            Text(
              order.number,
              textAlign: TextAlign.center,
              textDirection: TextDirection.ltr,
              style: Texts.figure.copyWith(color: _inkColor, fontSize: 24, height: 1.4),
            ),
            if (showsAmount)
              ColoredBox(
                color: _inkColor,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Text(
                    order.codAmount == 0
                        ? 'مدفوع، لا تقبض'
                        : '${formatNumber(order.codAmount)} د.ع',
                    textAlign: TextAlign.center,
                    style: Texts.strong.copyWith(color: _paper),
                  ),
                ),
              ),
            Text('إلى: ${order.recipientName ?? formatPhone(order.recipientPhone)}'),
            Text('العنوان: ${order.address}'),
          ],
        ),
      ),
    ),
  );
}
