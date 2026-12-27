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

  /// لم يصل الطلب التاجر، فيُسأل عن طريق الفرع
  bool get isCutOff => failure?.status == 0;

  /// بطاقة الفرع تقول إنه بلا إنترنت، فلا يُكتب مرة ثانية
  Widget? get problem => isCutOff ? null : failureNotice;

  /// يظهر بعد أن لا يصل الطلب. الرمز الصحيح يغيّر مبلغها في هاتفه، ويحكم السيرفر عندما تصله النتيجة
  Widget? byPhone(WorkStop stop, Wish wish, {String? back}) {
    if (!isCutOff) return null;
    final CourierDay(:courierId, :approvalKey, :branchPhone) = ref.read(workDayProvider)!.server;
    return ByPhoneCard(
      stop.number,
      branchPhone: branchPhone,
      onCode: (code) {
        if (code != approvalCode(approvalKey, stop.number, wish)) return false;
        ref
            .read(storeProvider)
            .hear(
              HeardApproval(
                courierId: courierId,
                number: stop.number,
                amount: wish.amount,
                back: back,
                code: code,
              ),
            );
        context.go('/day/${stop.number}');
        return true;
      },
    );
  }
}
