import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../team/owner_code.dart';

/// ينقل صاحب الحساب حسابه إلى رقم آخر: رمز يصل الجديد، ثم رمز يصل رقمه الآن
class NewPhoneScreen extends ConsumerStatefulWidget {
  const NewPhoneScreen({super.key});

  @override
  ConsumerState<NewPhoneScreen> createState() => _NewPhoneScreenState();
}

class _NewPhoneScreenState extends ConsumerState<NewPhoneScreen> with Submitting {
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
    context.go('/account');
    // خرج من كل أجهزته، وهذا منها
    ref.invalidate(meProvider);
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'رقم جديد لحسابك',
    subtitle: 'رمز إلى الجديد، ثم رمز إلى رقمك الآن',
    onBack: () => context.go('/account'),
    footer: [
      ?failureNotice,
      _isCodeSent
          ? AppButton('التالي', isBusy: isBusy, onPressed: _move)
          : AppButton(
              'أرسل رمزاً إليه',
              isBusy: isBusy,
              onPressed: _phone.text.length == 11 ? _sendCode : null,
            ),
    ],
    children: _isCodeSent
        ? [
            AppCard.rows([
              LineRow(
                label: 'رقمك الجديد',
                title: formatPhone(_phone.text),
                aside: AppButton(
                  'غيّره',
                  kind: ButtonKind.quiet,
                  isSmall: true,
                  onPressed: isBusy ? null : _anotherPhone,
                ),
              ),
            ]),
            const Text('الرمز الذي وصل الرقم الجديد', style: Texts.strong),
            CodeField(
              'الرمز الذي وصل ${_phone.text}',
              controller: _code,
              onFull: _move,
              error: errorOf('newCode'),
            ),
          ]
        : [
            AppField(
              'رقمك الجديد',
              controller: _phone,
              kind: FieldKind.phone,
              autofocus: true,
              error: errorOf('phone'),
              onChanged: (_) => setState(() => failure = null),
              onSubmitted: _sendCode,
            ),
            const Notice(
              'تحتاج الرقمين معك الآن. بعد النقل لا يخرج مالك يوماً كاملاً لحمايتك.',
              tone: Tone.warn,
            ),
            const Text('ضاع رقمك القديم؟ اتصل بنا.'),
          ],
  );
}
