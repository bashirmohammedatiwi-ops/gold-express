import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'customer_card.dart';
import 'known_customers.dart';

/// يحذف زبون هذه الشحنة من سجل التاجر. يظهر لمن في سجله وحده
class ForgetCustomer extends ConsumerStatefulWidget {
  const ForgetCustomer(this.phone, {super.key});
  final String phone;

  @override
  ConsumerState<ForgetCustomer> createState() => _ForgetCustomerState();
}

class _ForgetCustomerState extends ConsumerState<ForgetCustomer> with Submitting {
  Future<void> _ask() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'تحذفه من زبائنك؟',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          const Text('لا يُقترح اسمه ولا عنوانه عند كتابة رقمه. شحناته تبقى كما هي.'),
          AppButton(
            'نعم، احذفه',
            kind: ButtonKind.danger,
            onPressed: () => Navigator.pop(context, true),
          ),
          AppButton('لا', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
        ],
      ),
    );
    if (isSure ?? false) await _forget();
  }

  Future<void> _forget() async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/customer-removals', {'phone': widget.phone}),
    );
    if (!mounted || !isDone) return;
    showToast(context, 'حُذف من زبائنك');
    ref
      ..invalidate(customerLookupProvider(widget.phone))
      ..invalidate(knownCustomersProvider);
  }

  @override
  Widget build(BuildContext context) {
    final known = ref.watch(knownCustomersProvider).value ?? const [];
    if (!known.any((one) => one.phone == widget.phone)) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ?failureNotice,
        AppButton('احذف الزبون من زبائنك', kind: ButtonKind.quiet, isBusy: isBusy, onPressed: _ask),
      ],
    );
  }
}
