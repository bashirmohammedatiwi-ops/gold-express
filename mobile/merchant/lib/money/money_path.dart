import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../home/where_now.dart';
import '../session/me.dart';

/// طريق المال إلى يده في ثلاث محطات. ولا تُجمع: شحنة لم تُسلَّم قد ترجع
class MoneyPath extends ConsumerWidget {
  const MoneyPath(this.money, {super.key});
  final OwnMoney money;

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppCard(
    spacing: 2,
    children: [
      const Row(
        children: [
          Expanded(child: SectionTitle('طريق مالك')),
          Text('د.ع', style: Texts.small),
        ],
      ),
      _Station(
        'شحنات لم تُسلَّم بعد',
        note: 'لك إذا سُلّمت كلها',
        amount: money.expected,
        tone: Tone.neutral,
        isFirst: true,
        onTap: ref.watch(nowProvider).can(MemberPower.shipmentsRead)
            ? () => openOrders(context, ref, OwnView.running)
            : null,
      ),
      _Station(
        'مع المندوبين',
        note: 'سُلّمت، ويصل نقدها إلى الفرع',
        amount: money.waiting,
        tone: Tone.warn,
        onTap: () => context.go('/money/places/${DuePlace.waiting.code}'),
      ),
      _Station(
        'جاهز في الفرع',
        note: switch (money) {
          OwnMoney(payeeName: _?) => 'يخرج لشريكك',
          OwnMoney(open: _?) => 'تسحبه بعد أن ينتهي طلبك',
          _ when money.early != null => 'قد يشمل دفعات مبكرة قبل وصول النقد',
          _ => 'ما وصل إلى الفرع من مستحقاتك',
        },
        amount: money.available,
        tone: Tone.good,
        isLast: true,
        onTap: () => context.go('/money/places/${DuePlace.available.code}'),
      ),
    ],
  );
}

class _Station extends StatelessWidget {
  const _Station(
    this.name, {
    required this.note,
    required this.amount,
    required this.tone,
    this.isFirst = false,
    this.isLast = false,
    this.onTap,
  });
  final String name;
  final String note;
  final int amount;
  final Tone tone;
  final bool isFirst;
  final bool isLast;

  /// ما ليس فيه شيء لا يُفتح
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: InkWell(
      onTap: amount == 0 ? null : onTap,
      child: CustomPaint(
        painter: _Road(context.palette.controlLine, isFirst: isFirst, isLast: isLast),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(
              spacing: 13,
              children: [
                SizedBox(
                  width: _Road.width,
                  child: Center(child: Dot(tone)),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    spacing: 2,
                    children: [
                      Wrap(
                        alignment: WrapAlignment.spaceBetween,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        spacing: 8,
                        runSpacing: 2,
                        children: [
                          Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Flexible(child: Text(name, style: Texts.strong)),
                              if (onTap != null && amount != 0)
                                Icon(
                                  LucideIcons.chevronLeft,
                                  size: 18,
                                  color: context.palette.link,
                                ),
                            ],
                          ),
                          Text(
                            formatNumber(amount),
                            textDirection: TextDirection.ltr,
                            style: Texts.figure.copyWith(
                              fontSize: 20,
                              color: amount == 0
                                  ? context.palette.muted
                                  : isLast
                                  ? context.palette.good
                                  : context.palette.ink,
                            ),
                          ),
                        ],
                      ),
                      Text(note, style: Texts.small.copyWith(color: context.palette.muted)),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// النقاط بين محطة والتي بعدها
class _Road extends CustomPainter {
  const _Road(this.color, {required this.isFirst, required this.isLast});
  final Color color;
  final bool isFirst;
  final bool isLast;

  static const width = 16.0;

  /// حول المعيّن
  static const _gap = 13.0;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()..color = color;
    final middle = size.height / 2;
    void dots(double from, double to) {
      for (var at = from; at <= to; at += 5) {
        canvas.drawCircle(Offset(size.width - width / 2, at), 1.25, paint);
      }
    }

    if (!isFirst) dots(0, middle - _gap);
    if (!isLast) dots(middle + _gap, size.height);
  }

  @override
  bool shouldRepaint(_Road old) =>
      color != old.color || isFirst != old.isFirst || isLast != old.isLast;
}
