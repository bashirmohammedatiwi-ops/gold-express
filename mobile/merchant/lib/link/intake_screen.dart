import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/shipment_data.dart';
import 'intake_fields.dart';
import 'link_data.dart';
import 'secret_screen.dart';

/// نظام يرسل طلباته بشكله: رابط يضعه فيه، ثم يقول مرة أين كل حقل في طلباته
class IntakeScreen extends ConsumerStatefulWidget {
  const IntakeScreen(this.id, {super.key});
  final int id;

  @override
  ConsumerState<IntakeScreen> createState() => _IntakeScreenState();
}

class _IntakeScreenState extends ConsumerState<IntakeScreen> with Submitting {
  /// الرابط يظهر مرة واحدة
  String? _link;

  /// غيّرها ولم يحفظها بعد
  Map<UploadField, String>? _fields;
  bool? _inThousands;

  String get _path => keyPath(widget.id, 'intake');

  void _refresh() => ref.invalidate(intakeProvider(widget.id));

  Future<void> _open() => submit(() async {
    final made = await ref.read(apiProvider).post(_path);
    _refresh();
    if (mounted) setState(() => _link = made['url'] as String);
  });

  Future<void> _replace() async {
    final isSure = await _ask(
      title: 'رابط جديد؟',
      text: 'الرابط القديم يتوقف الآن، ولا تصلنا طلبات نظامك حتى تضع الجديد مكانه.',
      yes: 'أعطني رابطاً جديداً',
    );
    if (isSure && mounted) await _open();
  }

  Future<void> _remove() async {
    final isSure = await _ask(
      title: 'توقف الاستقبال؟',
      text: 'لا نستقبل طلبات نظامك بعدها، وتُحذف الطلبات التي تنتظر. الشحنات التي أُنشئت تكمل طريقها.',
      yes: 'أوقفه',
    );
    if (!isSure || !mounted) return;
    if (!await submit(() => ref.read(apiProvider).post('$_path/remove')) || !mounted) return;
    _refresh();
    showToast(context, 'توقف الاستقبال');
  }

  Future<bool> _ask({required String title, required String text, required String yes}) async =>
      await showSheet<bool>(
        context,
        title: title,
        child: _Question(text, yes: yes),
      ) ??
      false;

  Future<void> _save(Intake intake) => _create(
    () => ref.read(apiProvider).put(_path, {
      'fields': [
        for (final MapEntry(key: field, value: path) in (_fields ?? pathsOf(intake)).entries)
          {'field': field.code, 'path': path},
      ],
      'inThousands': _inThousands ?? intake.inThousands,
    }),
  );

  Future<void> _create(Future<Object?> Function() send) async {
    if (!await submit(send) || !mounted) return;
    setState(() {
      _fields = null;
      _inThousands = null;
    });
    _refresh();
    refreshShipments(ref);
  }

  @override
  Widget build(BuildContext context) {
    if (_link case final link?) {
      return SecretScreen(
        title: 'رابط الاستقبال',
        secret: link,
        use: 'ضعه في نظامك حيث يطلب عنواناً يرسل إليه الطلبات الجديدة، وقد يسميه Webhook.',
        onDone: () => setState(() => _link = null),
      );
    }
    final state = ref.watch(intakeProvider(widget.id));
    return AppScreen(
      title: 'استقبال الطلبات',
      subtitle: 'من نظام لا يعرف واجهتنا',
      onBack: () => context.go('/account/link/${widget.id}'),
      onRefresh: () => ref.refresh(intakeProvider(widget.id).future),
      footer: state.hasValue ? _footer(state.value) : const [],
      children: [
        Loaded(
          state,
          onRetry: _refresh,
          builder: (intake) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            spacing: 14,
            children: [
              ?failureNotice,
              if (intake == null) const _HowItWorks() else ..._body(intake),
            ],
          ),
        ),
      ],
    );
  }

  List<Widget> _footer(Intake? intake) {
    if (intake == null) {
      return [AppButton('أنشئ الرابط', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _open)];
    }
    final isChanged = _fields != null || _inThousands != null;
    if (intake.lastAt == null || (intake.isSaved && !isChanged)) return const [];
    final isComplete = missingIn(intake, _fields ?? pathsOf(intake)).isEmpty;
    return [
      AppButton(
        intake.waiting + intake.refused > 0 ? 'احفظ وأنشئ الشحنات' : 'احفظ',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: isComplete ? () => _save(intake) : null,
      ),
    ];
  }

  List<Widget> _body(Intake intake) {
    final manage = AppCard.rows([
      LineRow(
        title: 'رابط جديد',
        note: 'إذا ضاع الرابط أو عرفه غيرك',
        mark: const DiamondIcon(LucideIcons.refreshCw),
        onTap: isBusy ? null : _replace,
      ),
      LineRow(
        title: 'أوقف الاستقبال',
        mark: const DiamondIcon(LucideIcons.ban, tone: Tone.bad),
        onTap: isBusy ? null : _remove,
      ),
    ]);
    if (intake.lastAt == null) {
      return [
        const AppCard(
          children: [
            Text('ننتظر أول طلب', style: Texts.title),
            Text('ضع الرابط في نظامك، ثم أرسل منه طلباً واحداً. يظهر هنا خلال ثوانٍ.'),
          ],
        ),
        manage,
      ];
    }
    final fields = _fields ?? pathsOf(intake);
    final card = IntakeFieldsCard(
      intake,
      chosen: fields,
      onChange: isBusy ? null : (fields) => setState(() => _fields = fields),
    );
    return [
      if (!intake.isSaved)
        const Notice('هذا طلب من نظامك. تأكد أن كل حقل في مكانه، ثم احفظ', tone: Tone.warn)
      else
        _Counts(intake),
      if (intake.asksThousands || intake.inThousands)
        AppCard.rows([
          YesNoRow(
            'المبالغ مكتوبة بالألف',
            note: '45 في نظامك تعني 45,000',
            isOn: _inThousands ?? intake.inThousands,
            onChange: isBusy ? null : (isOn) => setState(() => _inThousands = isOn),
          ),
        ]),
      if (intake.isSaved && intake.refused > 0) ..._problems(intake),
      if (intake.changed.isNotEmpty) ...[
        const SectionTitle('أُعيدت بمبلغ آخر'),
        _orders(intake.changed),
        const Text(
          'الشحنة لا تتغير بإعادة الطلب. إذا كان المبلغ الجديد هو الصحيح فغيّره من صفحتها.',
        ),
      ],
      if (intake.isSaved) Disclosure('أين كل حقل في طلباتك', children: [card]) else card,
      manage,
    ];
  }

  List<Widget> _problems(Intake intake) => [
    SectionTitle('لم تُنشأ: ${formatNumber(intake.refused)}'),
    _orders(intake.problems),
    const Text('صحح الطلب في نظامك وأرسله ثانية. وإذا كان السبب عندنا فأعد المحاولة.'),
    AppButton(
      'أعد المحاولة',
      icon: LucideIcons.refreshCw,
      kind: ButtonKind.plain,
      isBusy: isBusy,
      onPressed: () => _create(() => ref.read(apiProvider).post('$_path/retry')),
    ),
  ];

  Widget _orders(List<IntakeProblem> orders) => AppCard.rows([
    for (final IntakeProblem(:reference, :name, :phone, :text, :at) in orders)
      LineRow(
        title: reference == null ? 'طلب بلا رقم' : 'الطلب $reference',
        detail: text,
        note: [?name, ?phone, formatMoment(at)].join('، '),
      ),
  ]);
}

class _HowItWorks extends StatelessWidget {
  const _HowItWorks();

  @override
  Widget build(BuildContext context) => const AppCard(
    children: [
      Text('كيف يعمل؟', style: Texts.title),
      Text('1. تأخذ رابطاً وتضعه في نظامك.'),
      Text('2. يصلنا أول طلب، فتقول لنا أين الهاتف والعنوان والمبلغ فيه.'),
      Text('3. بعدها كل طلب جديد يصير شحنة وحده.'),
    ],
  );
}

class _Counts extends StatelessWidget {
  const _Counts(this.intake);
  final Intake intake;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    LineRow(
      title: 'أُنشئت في آخر $intakeDays أيام: ${formatNumber(intake.created)}',
      note: 'آخر طلب: ${formatMoment(intake.lastAt!)}',
      mark: const Dot(Tone.good),
    ),
    if (intake.waiting > 0)
      LineRow(
        title: 'تنتظر: ${formatNumber(intake.waiting)}',
        note: 'اضغط «أعد المحاولة» لننشئها',
        mark: const Dot(Tone.warn),
      ),
  ]);
}

class _Question extends StatelessWidget {
  const _Question(this.text, {required this.yes});
  final String text;
  final String yes;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      Text(text),
      AppButton(yes, kind: ButtonKind.danger, onPressed: () => Navigator.pop(context, true)),
      AppButton('إلغاء', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context, false)),
    ],
  );
}
