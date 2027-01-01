import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'shop_data.dart';

/// إعلاناتنا على هاتف صاحب الحساب. لا تظهر ورسائل الهاتف مطفأة عندنا
class PhoneMessages extends ConsumerStatefulWidget {
  const PhoneMessages({super.key});

  @override
  ConsumerState<PhoneMessages> createState() => _PhoneMessagesState();
}

class _PhoneMessagesState extends ConsumerState<PhoneMessages> with Submitting {
  Future<void> _change({required bool isStopped}) async {
    final isSaved = await submit(
      () => ref.read(apiProvider).put('/merchant-app/phone-messages', {'stop': isStopped}),
    );
    if (mounted && isSaved) ref.invalidate(phoneMessagesProvider);
  }

  @override
  Widget build(BuildContext context) => switch (ref.watch(phoneMessagesProvider).value) {
    null => const SizedBox.shrink(),
    final isStopped => AppCard(
      children: [
        YesNoRow(
          'إعلاناتنا رسالة على هاتفك',
          note: isStopped
              ? 'تقرؤها في «التنبيهات» وحدها. ورمز الدخول يصلك إذا طلبته.'
              : 'المهم منها رسالة، وكلها في «التنبيهات».',
          isOn: !isStopped,
          onChange: isBusy ? null : (isOn) => _change(isStopped: !isOn),
        ),
        ?failureNotice,
      ],
    ),
  };
}
