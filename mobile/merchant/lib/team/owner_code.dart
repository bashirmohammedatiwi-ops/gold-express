import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

/// يحفظ، وإذا قال السيرفر إن التغيير يحتاج رمزاً طلبه من صاحب الحساب.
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

/// لما نعرف أنه يحتاج رمزاً دائماً. رمز الشحنة يطلبه موظف، ويصل هاتف صاحب الحساب
Future<bool> confirmWithCode(
  BuildContext context,
  WidgetRef ref, {
  required String why,
  required Future<void> Function(String code) save,
  String? shipment,
}) async {
  final path = shipment == null ? 'owner-code' : 'shipments/$shipment/change-code';
  final sent = CodeFrom.fromJson(await ref.read(apiProvider).post('/merchant-app/$path'));
  if (!context.mounted) return false;
  final isSaved = await showSheet<bool>(
    context,
    title: shipment == null || sent.from == CodeSource.password ? 'أكد أنك أنت' : 'رمز صاحب الحساب',
    child: _CodeForm(why: why, from: sent.from, isMine: shipment == null, save: save),
  );
  return isSaved ?? false;
}

class _CodeForm extends StatefulWidget {
  const _CodeForm({
    required this.why,
    required this.from,
    required this.isMine,
    required this.save,
  });

  /// ما الذي يؤكده
  final String why;
  final CodeSource from;
  final bool isMine;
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
    if (!mounted) return;
    isSaved ? Navigator.pop(context, true) : _code.clear();
  }

  bool get _isFromApp => widget.from == CodeSource.app;
  bool get _isPassword => widget.from == CodeSource.password;

  String get _how => switch (widget.from) {
    CodeSource.password => 'اكتب كلمة سرك.',
    CodeSource.app => 'اكتب الرمز من تطبيق المصادقة.',
    _ => 'اكتب الرمز الذي وصل ${widget.isMine ? 'هاتفك' : 'هاتف صاحب الحساب'} الآن.',
  };

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      Text('${widget.why}. $_how'),
      if (_isPassword)
        AppField(
          'كلمة السر',
          controller: _code,
          kind: FieldKind.password,
          autofocus: true,
          error: errorOf('code'),
          onSubmitted: _confirm,
        )
      else
        CodeField('رمز التأكيد', controller: _code, onFull: _confirm, error: errorOf('code')),
      if (_isFromApp)
        Text(
          'استعملت هذا الرمز قبل قليل؟ انتظر الذي بعده، فكل رمز لمرة واحدة.',
          style: Texts.small.copyWith(color: context.palette.muted),
        ),
      ?failureNotice,
      AppButton('أكد', isBusy: isBusy, onPressed: _confirm),
      AppButton('رجوع', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context, false)),
    ],
  );
}
