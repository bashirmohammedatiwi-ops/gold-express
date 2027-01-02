import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// يبدّل كلمته وهو داخل، فيخرج كل جهاز غير هذا
class NewPasswordScreen extends ConsumerStatefulWidget {
  const NewPasswordScreen({super.key});

  @override
  ConsumerState<NewPasswordScreen> createState() => _NewPasswordScreenState();
}

class _NewPasswordScreenState extends ConsumerState<NewPasswordScreen> with Submitting {
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _again = TextEditingController();
  bool _isDifferent = false;

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _again.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _isDifferent = _next.text != _again.text);
    if (_isDifferent) return;
    final isSaved = await submit(
      () => ref.read(apiProvider).post('/merchant-app/own-password', {
        'currentPassword': _current.text,
        'newPassword': _next.text,
      }),
    );
    if (!isSaved || !mounted) return;
    showToast(context, 'تبدلت كلمة سرك، وخرجت أجهزتك الأخرى');
    context.go('/account');
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'كلمة سر جديدة',
    subtitle: 'تخرج من أجهزتك الأخرى، وتبقى هنا',
    onBack: () => context.go('/account'),
    footer: [AppButton('غيّرها', isBusy: isBusy, onPressed: _save)],
    children: [
      AppField(
        'كلمة السر الحالية',
        controller: _current,
        kind: FieldKind.password,
        autofocus: true,
        error: errorOf('currentPassword'),
      ),
      AppField(
        'كلمة السر الجديدة',
        controller: _next,
        kind: FieldKind.password,
        isNew: true,
        hint: '$passwordMin أحرف على الأقل. لا تقلها لأحد، ولا لموظفنا.',
        error: errorOf('newPassword'),
      ),
      AppField(
        'اكتبها مرة ثانية',
        controller: _again,
        kind: FieldKind.password,
        isNew: true,
        error: _isDifferent ? 'لا تشبه الأولى' : null,
        onSubmitted: _save,
      ),
      ?failureNotice,
    ],
  );
}
