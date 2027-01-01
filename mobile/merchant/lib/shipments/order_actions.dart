import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../changes/what_changes_screen.dart';
import '../handovers/handover_data.dart';
import '../help/help_data.dart';
import '../printing/print_screen.dart';
import '../session/me.dart';
import 'add_parcel_screen.dart';

/// كل ما يُعمل بالطلب غير خطوته التالية، سطر لكل فعل. ما لا يصح الآن لا يظهر
class OrderActions extends ConsumerStatefulWidget {
  const OrderActions(this.order, {super.key});
  final OwnShipment order;

  @override
  ConsumerState<OrderActions> createState() => _OrderActionsState();
}

class _OrderActionsState extends ConsumerState<OrderActions> with Submitting {
  OwnShipment get _order => widget.order;

  Future<void> _keep() async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/hold-back', {
        'numbers': [_order.number],
        'isHeldBack': true,
      }),
    );
    if (!mounted) return;
    refreshHandovers(ref);
    if (isDone) showToast(context, 'أبقيته عندك، فلا يأخذه المندوب');
  }

  Future<void> _askCancel() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'تلغي هذا الطلب؟',
      child: Builder(
        builder: (sheet) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            const Text('لا يأخذه المندوب، ولا أجرة عليه. لا يمكنك إرجاعه بعدها.'),
            AppButton(
              'نعم، ألغه',
              kind: ButtonKind.danger,
              onPressed: () => Navigator.pop(sheet, true),
            ),
            AppButton('لا', kind: ButtonKind.plain, onPressed: () => Navigator.pop(sheet)),
          ],
        ),
      ),
    );
    if (!(isSure ?? false) || !mounted) return;
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/shipments/${_order.number}/cancel'),
    );
    if (!mounted) return;
    refreshReadyShipments(ref);
    if (isDone) showToast(context, 'أُلغي الطلب');
  }

  @override
  Widget build(BuildContext context) {
    final order = _order;
    final OwnShipment(:number, :mayEdit, :mayPrint, :isPrinted, :isHeldBack) = order;
    final now = ref.watch(nowProvider);
    final mayWrite = now.can(MemberPower.changesRequest);
    final mayTalk = now.can(MemberPower.ticketsOpen);
    final step = order.next?.step;
    Widget row(IconData icon, String title, VoidCallback onTap, {String? note, Tone? tone}) =>
        LineRow(
          title: title,
          note: note,
          mark: DiamondIcon(icon, tone: tone ?? Tone.neutral),
          onTap: isBusy ? null : onTap,
        );
    void open(String path) => context.push(path);
    final rows = [
      if (mayEdit)
        row(LucideIcons.pencil, 'عدّل الطلب', () => open('/orders/$number/edit'))
      else if (mayChange(order, mayWrite: mayWrite))
        row(
          LucideIcons.pencil,
          'غيّر العنوان أو الموعد أو المبلغ',
          () => open(changesPath(number)),
          note: 'أو اطلب أن يرجع إليك',
        )
      // ما لا يُعدَّل يُكتب عنه، في كل حال
      else if (mayWrite)
        row(
          LucideIcons.penLine,
          'اكتب ما تريده عنه',
          () => open('/help/write?number=$number'),
          note: 'يقرأه موظف المتابعة',
        ),
      if (mayPrint && step != OwnStep.print)
        row(
          LucideIcons.printer,
          isPrinted ? 'اطبع الملصق مرة أخرى' : 'اطبع الملصق',
          () => openPrint(context, [number]),
        ),
      if (mayEdit && takesMoreParcels(order))
        row(
          LucideIcons.packagePlus,
          'أضف طرداً إلى هذا الطلب',
          () => open('/orders/$number/parcel'),
          note: 'للزبون نفسه، بلا أجرة ثانية',
        ),
      if (mayPrint && !isHeldBack)
        row(LucideIcons.hand, 'أبقه عندي', _keep, note: 'لا يأخذه المندوب حتى تعيده له'),
      if (order.mayReport && now.mayReport(OwnProblem.late))
        row(
          LucideIcons.triangleAlert,
          'عندي مشكلة في هذا الطلب',
          () => open('/orders/$number/problem'),
        )
      else if (mayTalk)
        row(
          LucideIcons.headset,
          'رسائلك عن هذا الطلب',
          () => open('/orders/$number/problem'),
          note: 'تابع رسالة سابقة، أو اكتب لنا',
        ),
      row(LucideIcons.history, 'ما حدث للطلب', () => open('/orders/$number/moves')),
      if (mayEdit) row(LucideIcons.x, 'ألغِ الطلب', _askCancel, tone: Tone.bad),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 10,
      children: [?failureNotice, AppCard.rows(rows)],
    );
  }
}
