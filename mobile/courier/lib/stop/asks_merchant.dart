import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../day/day_sync.dart';
import '../day/work_day.dart';
import '../store/heard_approvals.dart';
import '../store/phone_store.dart';
import 'by_phone_card.dart';

int amountIn(TextEditingController typed) => int.tryParse(digitsOf(typed.text)) ?? 0;

/// يرسل ما يريده الزبون إلى التاجر ويعود إلى القائمة. لا يتغير شيء قبل رده
mixin AsksMerchant<W extends ConsumerStatefulWidget> on ConsumerState<W>, Submitting<W> {
  /// يبقى نفسه مع كل محاولة، فلا يصل التاجر طلبان
  final _requestId = const Uuid().v4();

  Future<void> ask(String number, {required int amount, required Map<String, Object?> wish}) async {
    final isSent = await submit(
      () => ref.read(apiProvider).post('/shipments/$number/amounts', {
        'requestId': _requestId,
        'amount': amount,
        'note': null,
        ...wish,
      }),
    );
    if (!isSent || !mounted) return;
    await ref.read(daySyncProvider.notifier).now();
    if (mounted) context.go('/day');
  }

  /// يظهر بعد أن لا يصل الطلب. الرمز الصحيح يغيّر مبلغها في هاتفه، ويحكم السيرفر عندما تصله النتيجة
  Widget? byPhone(WorkStop stop, Wish wish, {String? back}) {
    if (failure?.status != 0) return null;
    final CourierDay(:courierId, :approvalKey, :branchPhone) = ref.read(workDayProvider)!.server;
    return ByPhoneCard(
      branchPhone: branchPhone,
      onCode: (code) {
        if (code != approvalCode(approvalKey, stop.number, wish)) return false;
        final CourierStop(:number) = stop.stop;
        ref
            .read(storeProvider)
            .hear(
              HeardApproval(
                courierId: courierId,
                number: number,
                amount: wish.amount,
                back: back,
                code: code,
              ),
            );
        context.go('/day/$number');
        return true;
      },
    );
  }
}

/// كم يدفع الزبون: يكتبه، أو ينقصه ويزيده بالألف
class PaysCard extends StatelessWidget {
  const PaysCard(
    this.typed, {
    super.key,
    required this.current,
    this.most,
    this.error,
    required this.onChanged,
  });
  final TextEditingController typed;
  final int current;

  /// مبلغها الآن إذا لم يُذكر غيره
  final int? most;
  final String? error;
  final VoidCallback onChanged;

  static const _step = 1000;

  void _move(int by) {
    typed.text = formatNumber((amountIn(typed) + by).clamp(0, most ?? current));
    onChanged();
  }

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 14,
    children: [
      AppField(
        'الزبون يدفع',
        controller: typed,
        kind: FieldKind.amount,
        hint: 'بدل ${formatNumber(current)}',
        error: error,
        onChanged: (_) => onChanged(),
      ),
      Row(
        spacing: 10,
        children: [
          for (final (label, by) in const [('ناقص ألف', -_step), ('زائد ألف', _step)])
            Expanded(
              child: AppButton(label, kind: ButtonKind.plain, onPressed: () => _move(by)),
            ),
        ],
      ),
    ],
  );
}
