import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'me.dart';

/// أول مرة، أو نسي كلمته. برمز يصل هاتفه، أو ممن يعطيه كلمة مؤقتة إذا كانت الرسائل مغلقة
class ForgotPassword extends ConsumerWidget {
  const ForgotPassword({super.key, required this.phone, required this.onBack});
  final TextEditingController phone;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final from = ref.watch(codeSourceProvider);
    if (from.value == CodeSource.app || from.value == CodeSource.password) {
      return _InPerson(onBack: onBack);
    }
    if (from.hasValue) return _ByMessage(phone: phone, onBack: onBack);
    return AppScreen(
      title: 'كلمة السر',
      onBack: onBack,
      children: [
        Loaded(
          from,
          onRetry: () => ref.invalidate(codeSourceProvider),
          builder: (_) => const SizedBox.shrink(),
        ),
      ],
    );
  }
}

class _InPerson extends StatelessWidget {
  const _InPerson({required this.onBack});
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'تدخل بكلمة مؤقتة',
    onBack: onBack,
    footer: [AppButton('عندي كلمة مؤقتة', onPressed: onBack)],
    children: [
      AppCard.rows(const [
        LineRow(
          mark: DiamondIcon(LucideIcons.store),
          title: 'صاحب الحساب',
          note: 'احضر بهويتك إلى فرعك، ويعطيك الموظف كلمة مؤقتة',
        ),
        LineRow(
          mark: DiamondIcon(LucideIcons.users),
          title: 'موظف عند تاجر',
          note: 'يعطيك صاحب الحساب كلمة مؤقتة من «موظفوك»',
        ),
      ]),
      const Text('اكتبها مكان كلمة السر، ثم تختار كلمتك أنت.'),
    ],
  );
}

class _ByMessage extends ConsumerStatefulWidget {
  const _ByMessage({required this.phone, required this.onBack});
  final TextEditingController phone;
  final VoidCallback onBack;

  @override
  ConsumerState<_ByMessage> createState() => _ByMessageState();
}

class _ByMessageState extends ConsumerState<_ByMessage> with Submitting {
  final _code = TextEditingController();
  final _password = TextEditingController();
  bool _isCodeSent = false;

  @override
  void dispose() {
    _code.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _sendCode() => submit(() async {
    await ref.read(apiProvider).post('/merchant-app/auth/code', {'phone': widget.phone.text});
    if (mounted) setState(() => _isCodeSent = true);
  });

  Future<void> _choose() => submit(() async {
    await ref.read(apiProvider).post('/merchant-app/auth/password', {
      'phone': widget.phone.text,
      'code': _code.text,
      'password': _password.text,
    });
    if (mounted) ref.invalidate(meProvider);
  });

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'اختر كلمة سر',
    subtitle: 'نرسل رمزاً إلى هاتفك المسجل عندنا',
    isBlue: true,
    onBack: widget.onBack,
    footer: _isCodeSent
        ? [
            AppButton('احفظ وادخل', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _choose),
            AppButton('أرسل رمزاً آخر', kind: ButtonKind.plain, onPressed: _sendCode),
          ]
        : [AppButton('أرسل الرمز', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _sendCode)],
    children: [
      // لا نقول إن كان الرقم معروفاً، فلا يُجرَّب ليُعرف من يعمل عندنا
      if (_isCodeSent)
        Notice('إذا كان ${formatPhone(widget.phone.text)} مسجلاً عندنا وصله رمز الآن.'),
      AppCard(
        spacing: 16,
        children: [
          if (_isCodeSent) ...[
            AppField(
              'الرمز',
              controller: _code,
              kind: FieldKind.code,
              autofocus: true,
              error: errorOf('code'),
            ),
            AppField(
              'كلمة السر الجديدة',
              controller: _password,
              kind: FieldKind.password,
              isNew: true,
              hint: '$passwordMin أحرف على الأقل',
              error: errorOf('password'),
              onSubmitted: _choose,
            ),
          ] else
            AppField(
              'رقم الموبايل',
              controller: widget.phone,
              kind: FieldKind.phone,
              error: errorOf('phone'),
              onSubmitted: _sendCode,
            ),
          ?failureNotice,
        ],
      ),
    ],
  );
}
