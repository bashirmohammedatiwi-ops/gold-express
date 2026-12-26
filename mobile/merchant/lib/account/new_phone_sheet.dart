import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../team/owner_code.dart';

/// ينقل صاحب الحساب حسابه إلى رقم آخر: رمز يصل الجديد، ثم رمز يصل رقمه الآن
class NewPhoneSheet extends ConsumerStatefulWidget {
  const NewPhoneSheet({super.key});

  @override
  ConsumerState<NewPhoneSheet> createState() => _NewPhoneSheetState();
}

class _NewPhoneSheetState extends ConsumerState<NewPhoneSheet> with Submitting {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  bool _isCodeSent = false;

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  void _anotherPhone() => setState(() {
    _isCodeSent = false;
    _code.clear();
  });

  Future<void> _sendCode() => submit(() async {
    await ref.read(apiProvider).post('/merchant-app/owner-phone/code', {'phone': _phone.text});
    if (mounted) setState(() => _isCodeSent = true);
  });

  Future<void> _move() async {
    var isMoved = false;
    await submit(() async {
      ApiFailure? mine;
      isMoved = await confirmWithCode(
        context,
        ref,
        why: 'سينتقل حسابك إلى ${_phone.text}',
        save: (code) async {
          try {
            await ref.read(apiProvider).put('/merchant-app/owner-phone', {
              'phone': _phone.text,
              'newCode': _code.text,
              'code': code,
            });
          } on ApiFailure catch (failure) {
            // الخطأ في الرقم الجديد أو رمزه يُصحح هنا، لا في نافذة الرمز الثاني
            if (!failure.fields.keys.any(const {'phone', 'newCode'}.contains)) rethrow;
            mine = failure;
          }
        },
      );
      if (mine case final failure?) {
        isMoved = false;
        if (failure.fields.containsKey('phone')) _anotherPhone();
        throw failure;
      }
    });
    if (!mounted || !isMoved) return;
    showToast(context, 'انتقل حسابك. ادخل برقمك الجديد');
    Navigator.pop(context);
    // خرج من كل أجهزته، وهذا منها
    ref.invalidate(meProvider);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: _isCodeSent
        ? [
            AppField(
              'الرمز الذي وصل ${_phone.text}',
              controller: _code,
              kind: FieldKind.code,
              autofocus: true,
              error: errorOf('newCode'),
              onSubmitted: _move,
            ),
            const Text('بعدها نرسل رمزاً إلى رقمك الآن.'),
            ?failureNotice,
            AppButton('التالي', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _move),
            AppButton('رقم آخر', kind: ButtonKind.quiet, onPressed: _anotherPhone),
          ]
        : [
            AppField(
              'رقمك الجديد',
              controller: _phone,
              kind: FieldKind.phone,
              autofocus: true,
              error: errorOf('phone'),
              onSubmitted: _sendCode,
            ),
            const Text(
              'تحتاج الرقمين معك الآن. بعد النقل تدخل برقمك الجديد، ولا يخرج مالك يوماً كاملاً لحمايتك. '
              'ضاع رقمك القديم؟ اتصل بنا.',
            ),
            ?failureNotice,
            AppButton(
              'أرسل رمزاً إليه',
              kind: ButtonKind.gold,
              isBusy: isBusy,
              onPressed: _sendCode,
            ),
          ],
  );
}
