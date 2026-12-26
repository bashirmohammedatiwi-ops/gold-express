import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

/// انقطع إنترنته: يسأل الفرع التاجر عنه، ثم يقرأ له رمز الموافقة
class ByPhoneCard extends StatefulWidget {
  const ByPhoneCard(this.number, {super.key, required this.branchPhone, required this.onCode});
  final String number;
  final String? branchPhone;

  /// false إذا لم يكن الرمز لهذا الطلب
  final bool Function(String code) onCode;

  @override
  State<ByPhoneCard> createState() => _ByPhoneCardState();
}

class _ByPhoneCardState extends State<ByPhoneCard> {
  final _code = TextEditingController();
  bool _isWrong = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _typed(String text) {
    final code = digitsOf(text);
    setState(() => _isWrong = code.length == approvalCodeDigits && !widget.onCode(code));
  }

  @override
  Widget build(BuildContext context) => AppCard(
    tone: CardTone.waiting,
    spacing: 14,
    children: [
      const Text('بلا إنترنت؟ اسأل التاجر عن طريق الفرع', style: Texts.strong),
      Text('اقرأ لهم رقم الشحنة ${widget.number} وما كتبته هنا. إذا وافق التاجر يعطونك رمزاً.'),
      if (widget.branchPhone case final phone?)
        AppButton(
          'اتصل بالفرع',
          kind: ButtonKind.plain,
          icon: LucideIcons.phone,
          onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone)),
        ),
      AppField(
        'رمز الموافقة من الفرع',
        controller: _code,
        kind: FieldKind.code,
        digits: approvalCodeDigits,
        error: _isWrong ? 'ليس لهذا الطلب. تأكد معهم من الرمز والمبلغ' : null,
        onChanged: _typed,
      ),
    ],
  );
}
