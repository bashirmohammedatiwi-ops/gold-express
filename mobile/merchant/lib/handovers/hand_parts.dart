import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../scan/paper_screen.dart';
import '../session/me.dart';
import '../tabs.dart';
import 'blank_labels.dart';

class NothingToHand extends StatelessWidget {
  const NothingToHand({super.key, required this.mayAdd});
  final bool mayAdd;

  @override
  Widget build(BuildContext context) => AppCard(
    children: [
      const Text('لا طلبات جاهزة للمندوب', style: Texts.title),
      Text(
        'كل طلب جديد يُحفظ يظهر هنا وحده.',
        style: Texts.body.copyWith(color: context.palette.muted),
      ),
      if (mayAdd)
        AppButton(
          'أضف طلباً',
          icon: LucideIcons.plus,
          kind: ButtonKind.gold,
          onPressed: () => context.go(Section.add.path),
        ),
    ],
  );
}

/// أعمال تجهيز لا يحتاجها كل تاجر كل يوم، فهي آخر القسم لا بين خطواته
class HandHelpers extends ConsumerWidget {
  const HandHelpers({super.key, required this.storeId, required this.ready});
  final int? storeId;
  final int ready;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    final rows = [
      if (ready > 1)
        LineRow(
          title: 'عدّ طلباتك بالكاميرا',
          note: 'تتأكد قبل أن يصل المندوب أن كلها أمامك',
          mark: const DiamondIcon(LucideIcons.scanBarcode),
          onTap: () => context.push(storeId == null ? '/hand/count' : '/hand/count?store=$storeId'),
        ),
      if (mayIssueLabels(now))
        LineRow(
          title: 'ملصقات فارغة',
          note: 'تطبعها قبل الطلب، وتربط رقمها به عند حفظه',
          mark: const DiamondIcon(LucideIcons.qrCode),
          onTap: () => openBlankLabels(context, ref, storeId ?? now.stores.firstOrNull?.id),
        ),
      if (mayCheckPapers(now))
        LineRow(
          title: 'طابق أوراق الوصولات',
          note: 'تمسحها، ونقول لك أين كل طلب منها',
          mark: const DiamondIcon(LucideIcons.clipboardCheck),
          onTap: () => context.push(papersPath),
        ),
    ];
    return rows.isEmpty
        ? const SizedBox.shrink()
        : Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 10,
            children: [const SectionTitle('يساعدك في التجهيز'), AppCard.rows(rows)],
          );
  }
}

/// ما عدّه المندوب، وزر تأكيده
class CountToConfirm extends StatelessWidget {
  const CountToConfirm(this.row, {super.key});
  final OwnHandoverRow row;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      Text(
        'عدّها ${row.courierName ?? 'المندوب'}: ${countOrders(row.count)}. تأكد من العدد وسلّمها.',
        style: Texts.body,
      ),
      AppButton(
        'أكّد العدد وسلّم',
        icon: LucideIcons.check,
        kind: ButtonKind.gold,
        onPressed: () => context.push('/handovers/${row.id}'),
      ),
    ],
  );
}
