import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../session/me.dart';
import '../tabs.dart';
import 'blank_label_step.dart';

/// انقطع الرد بعد إرسال طلب رقمه على ورقة في يده. لا نعرف هل حُفظ، فيُعاد الإرسال نفسه وحده
class UnsureSave extends ConsumerWidget {
  const UnsureSave(
    this.label, {
    super.key,
    required this.isAllowed,
    required this.isBusy,
    required this.failure,
    required this.onRetry,
  });
  final CheckedLabel label;

  /// ما زال يعمل في متجر الملصق
  final bool isAllowed;
  final bool isBusy;
  final ApiFailure? failure;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    return PopScope(
      canPop: false,
      child: AppScreen(
        title: isBusy ? 'نحفظ الطلب…' : 'لم نتأكد من الحفظ',
        children: [
          if (!isAllowed)
            const Notice('لم يعد هذا المتجر متاحاً لك. راجع مسؤول الحساب.', tone: Tone.warn)
          else ...[
            Text('ملصق ${label.number}، ${labelStore(now, label.storeId)}', style: Texts.strong),
            if (!isBusy) ...[
              if (failure case final problem?) Notice(problem.message, tone: Tone.bad),
              const Text('لا تكتب الطلب مرة ثانية. أعد إرساله كما هو عندما يعود الاتصال.'),
            ],
            AppButton('أعد إرسال الطلب نفسه', isBusy: isBusy, onPressed: isBusy ? null : onRetry),
            if (!isBusy && now.can(MemberPower.shipmentsRead))
              AppButton(
                'راجع طلباتك',
                kind: ButtonKind.plain,
                onPressed: () => context.push('/orders/search'),
              ),
          ],
        ],
      ),
    );
  }
}

/// تغيّر متجره أو صلاحيته وهو يكتب، فلا تنتقل بيانات الزبون إلى متجر آخر
class LostStore extends StatelessWidget {
  const LostStore({super.key, required this.mayRestart, required this.onRestart});
  final bool mayRestart;
  final VoidCallback? onRestart;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'تغيّر المتجر',
    children: [
      const Notice(
        'تغيّر المتجر أو صلاحيتك فيه. أوقفنا الكتابة حتى لا تنتقل بيانات الزبون إلى متجر آخر.',
        tone: Tone.warn,
      ),
      if (mayRestart)
        AppButton('اترك ما كتبته وابدأ من جديد', onPressed: onRestart)
      else
        AppButton('ارجع إلى حسابي', onPressed: () => context.go(Section.account.path)),
    ],
  );
}
