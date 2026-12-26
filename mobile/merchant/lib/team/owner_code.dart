import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

/// يحفظ، وإذا قال السيرفر إن التغيير يحتاج رمزاً أرسله إلى هاتف صاحب الحساب وطلبه منه.
/// يرجع false إذا تراجع.
Future<bool> saveWithCode(
  BuildContext context,
  WidgetRef ref, {
  required String why,
  required Future<void> Function(String? code) save,
}) async {
  try {
    await save(null);
    return true;
  } on ApiFailure catch (failure) {
    if (failure.code != 'code_needed') rethrow;
  }
  if (!context.mounted) return false;
  return confirmWithCode(context, ref, why: why, save: save);
}

/// لما نعرف أنه يحتاج رمزاً دائماً
Future<bool> confirmWithCode(
  BuildContext context,
  WidgetRef ref, {
  required String why,
  required Future<void> Function(String code) save,
}) async {
  await ref.read(apiProvider).post('/merchant-app/owner-code');
  if (!context.mounted) return false;
  final isSaved = await showSheet<bool>(
    context,
    title: why,
    child: _CodeForm(save: save),
  );
  return isSaved ?? false;
}

class _CodeForm extends StatefulWidget {
  const _CodeForm({required this.save});
  final Future<void> Function(String code) save;

  @override
  State<_CodeForm> createState() => _CodeFormState();
}

class _CodeFormState extends State<_CodeForm> with Submitting {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _confirm() async {
    final isSaved = await submit(() => widget.save(_code.text));
    if (isSaved && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      const Text('هذا يفتح مالك أو فريقك، فلا يكفي له هاتف مفتوح.'),
      AppField(
        'الرمز الذي وصل هاتفك الآن',
        controller: _code,
        kind: FieldKind.code,
        autofocus: true,
        error: errorOf('code'),
        onSubmitted: _confirm,
      ),
      ?failureNotice,
      AppButton('أوافق', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _confirm),
      AppButton('إلغاء', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context, false)),
    ],
  );
}
