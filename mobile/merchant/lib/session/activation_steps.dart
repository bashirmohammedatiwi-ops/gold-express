import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

/// خطوات صاحب الحساب وهو واقف في الفرع
const activationSteps = ['كلمة سر', 'التطبيق', 'الرمز'];

/// دخل بكلمة يعرفها من أعطاها له، فيختار غيرها
class NewPasswordStep extends StatefulWidget {
  const NewPasswordStep({
    super.key,
    required this.linksApp,
    required this.onSave,
    required this.onBack,
  });

  /// صاحب الحساب يربط بعدها تطبيق المصادقة
  final bool linksApp;
  final Future<void> Function(String password) onSave;
  final VoidCallback onBack;

  @override
  State<NewPasswordStep> createState() => _NewPasswordStepState();
}

class _NewPasswordStepState extends State<NewPasswordStep> with Submitting {
  final _password = TextEditingController();
  final _again = TextEditingController();
  bool _isDifferent = false;

  @override
  void dispose() {
    _password.dispose();
    _again.dispose();
    super.dispose();
  }

  void _save() {
    setState(() => _isDifferent = _password.text != _again.text);
    if (!_isDifferent) submit(() => widget.onSave(_password.text));
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'اختر كلمة سر لك',
    subtitle: widget.linksApp ? '1 من 3' : 'الكلمة التي أُعطيت لك مؤقتة',
    below: widget.linksApp ? const StepsLine(activationSteps, at: 0) : null,
    isBlue: true,
    onBack: widget.onBack,
    footer: [
      AppButton(
        widget.linksApp ? 'احفظ، والتالي' : 'احفظ وادخل',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _save,
      ),
    ],
    children: [
      AppCard(
        spacing: 16,
        children: [
          AppField(
            'كلمة السر الجديدة',
            controller: _password,
            kind: FieldKind.password,
            isNew: true,
            autofocus: true,
            hint: '$passwordMin أحرف على الأقل',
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
      ),
      Text(
        'لا تقلها لأحد، ولا لموظفنا.',
        textAlign: TextAlign.center,
        style: Texts.body.copyWith(color: Palette.onHeroMuted),
      ),
    ],
  );
}

/// على الهاتف نفسه لا يمسح صورة مربعة، فيُفتح التطبيق برابطه أو يُنسخ مفتاحه إليه
class LinkAppStep extends StatelessWidget {
  const LinkAppStep(this.setup, {super.key, required this.onLinked, required this.onBack});
  final MemberLoginSetup setup;
  final VoidCallback onLinked;
  final VoidCallback onBack;

  /// أربعة أربعة، كما تعرضه تطبيقات المصادقة
  String get _shown => setup.secret.replaceAllMapped(RegExp('.{4}(?!\$)'), (four) => '${four[0]} ');

  Future<void> _copy(BuildContext context) async {
    await Clipboard.setData(ClipboardData(text: setup.secret));
    if (context.mounted) showToast(context, 'نُسخ المفتاح');
  }

  Future<void> _open(BuildContext context) async {
    final isOpened = await launchUrl(
      Uri.parse(setup.uri),
      mode: LaunchMode.externalApplication,
    ).onError((_, _) => false);
    if (!isOpened && context.mounted) showToast(context, 'لم يُفتح تطبيق. نزّله أو انسخ المفتاح');
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'اربط تطبيق المصادقة',
    subtitle: '2 من 3',
    below: const StepsLine(activationSteps, at: 1),
    isBlue: true,
    onBack: onBack,
    footer: [AppButton('ربطته، والتالي', kind: ButtonKind.plain, onPressed: onLinked)],
    children: [
      Ticket(
        stub: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          spacing: 6,
          children: [
            Text(
              'لم يُفتح؟ انسخ المفتاح والصقه فيه',
              style: Texts.body.copyWith(color: context.palette.muted),
            ),
            Row(
              spacing: 12,
              children: [
                Expanded(
                  child: Text(
                    _shown,
                    textDirection: TextDirection.ltr,
                    textAlign: TextAlign.right,
                    style: Texts.strong,
                  ),
                ),
                AppButton(
                  'انسخ',
                  icon: LucideIcons.copy,
                  kind: ButtonKind.plain,
                  isSmall: true,
                  onPressed: () => _copy(context),
                ),
              ],
            ),
          ],
        ),
        children: [
          const Row(
            spacing: 12,
            children: [
              DiamondIcon(LucideIcons.shieldCheck, tone: Tone.warn),
              Expanded(
                child: Text(
                  'تطبيق مجاني يعطيك رمزاً يتغير كل نصف دقيقة، فلا يدخل حسابك من يعرف كلمة السر وحدها.',
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          AppButton(
            'افتح تطبيق المصادقة',
            icon: LucideIcons.smartphone,
            kind: ButtonKind.gold,
            onPressed: () => _open(context),
          ),
        ],
      ),
      const AppCard(
        spacing: 4,
        children: [
          Text('ليس في هاتفك؟', style: Texts.strong),
          Text('نزّل Google Authenticator أو Microsoft Authenticator من المتجر، ثم ارجع إلى هنا.'),
        ],
      ),
    ],
  );
}

/// قبل أن يغادر الفرع: بقيت الورقة والاتصال
class LinkedStep extends StatelessWidget {
  const LinkedStep({super.key, required this.onDone});
  final VoidCallback onDone;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: 'هاتفك مربوط',
    isBlue: true,
    footer: [AppButton('إلى الرئيسية', kind: ButtonKind.gold, onPressed: onDone)],
    children: [
      Ticket(
        stub: const Column(
          children: [
            LineRow(
              mark: DiamondIcon(LucideIcons.penLine, tone: Tone.warn),
              title: 'وقّع الورقة عند الموظف',
              note: 'يصورها أمامك ويرسلها إلى الإدارة',
            ),
            LineRow(
              mark: DiamondIcon(LucideIcons.phone),
              title: 'نتصل بك لنتأكد أنك أنت',
              note: 'على الرقم المكتوب في عقدك',
            ),
          ],
        ),
        children: const [
          Row(
            spacing: 12,
            children: [
              DiamondIcon(LucideIcons.check, tone: Tone.good),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('بقي شيئان', style: Texts.title),
                    Text('ليس عليك إلا الأول'),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 8),
        ],
      ),
      const AppCard(
        spacing: 4,
        children: [
          Text('تضيف طلباتك من الآن', style: Texts.strong),
          Text('سحب المال وتغيير من يستلمه يُفتحان بعد الموافقة.'),
        ],
      ),
    ],
  );
}
