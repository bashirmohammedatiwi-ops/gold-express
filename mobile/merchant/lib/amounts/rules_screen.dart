import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../money/destination_screen.dart';
import '../session/me.dart';

class Rules extends AsyncNotifier<MerchantRules> {
  static const _path = '/merchant-app/rules';

  @override
  Future<MerchantRules> build() async {
    ref.watch(workplaceProvider);
    return MerchantRules.fromJson(await ref.read(apiProvider).get(_path));
  }

  Future<void> save({required bool allowOpen, required bool allowPartial, int? minPercent}) async {
    final saved = await ref.read(apiProvider).put(_path, {
      'allowOpen': allowOpen,
      'allowPartial': allowPartial,
      'minPercent': minPercent,
    });
    state = AsyncData(MerchantRules.fromJson(saved));
    // الشحنة الجديدة تبدأ بقاعدة فتح الطرد
    ref.invalidate(meProvider);
  }
}

final rulesProvider = AsyncNotifierProvider.autoDispose<Rules, MerchantRules>(Rules.new);

/// يكتبها صاحب الحساب مرة، فلا تتوقف شحنة على مكالمة
class RulesScreen extends ConsumerWidget {
  const RulesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) => AppScreen(
    title: 'قواعد متجري',
    subtitle: 'كل جواب يُحفظ وحده',
    onBack: () => context.go('/account'),
    children: [
      Loaded(
        ref.watch(rulesProvider),
        onRetry: () => ref.invalidate(rulesProvider),
        builder: (rules) => _Questions(rules),
      ),
      const DestinationRow(),
    ],
  );
}

class _Questions extends ConsumerStatefulWidget {
  const _Questions(this.rules);
  final MerchantRules rules;

  @override
  ConsumerState<_Questions> createState() => _QuestionsState();
}

class _QuestionsState extends ConsumerState<_Questions> with Submitting {
  /// ما نقترحه أول مرة
  static const _usual = 90;

  Future<void> _save({bool? allowOpen, bool? allowPartial, int? Function()? minPercent}) async {
    await submit(
      () => ref
          .read(rulesProvider.notifier)
          .save(
            allowOpen: allowOpen ?? widget.rules.allowOpen,
            allowPartial: allowPartial ?? widget.rules.allowPartial,
            minPercent: minPercent == null ? widget.rules.minPercent : minPercent(),
          ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final MerchantRules(:allowOpen, :allowPartial, :minPercent) = widget.rules;
    ValueChanged<bool>? unlessBusy(ValueChanged<bool> change) => isBusy ? null : change;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        AppCard.rows([
          YesNoRow(
            'يفتح الزبون الطرد قبل الدفع',
            note: 'لكل شحنة جديدة، وتغيّره في الشحنة نفسها',
            isOn: allowOpen,
            onChange: unlessBusy((isOn) => _save(allowOpen: isOn)),
          ),
          YesNoRow(
            'يأخذ الزبون قسماً ويعيد الباقي',
            note: 'بأسعار القطع التي تكتبها',
            isOn: allowPartial,
            onChange: unlessBusy((isOn) => _save(allowPartial: isOn)),
          ),
          YesNoRow(
            'نوافق عنك على تخفيض بسيط',
            note: 'لا يعرف حدّه المندوب ولا موظفوك',
            isOn: minPercent != null,
            onChange: unlessBusy((isOn) => _save(minPercent: () => isOn ? _usual : null)),
          ),
        ]),
        ?failureNotice,
        if (minPercent != null)
          _Least(
            minPercent,
            isBusy: isBusy,
            onSave: (percent) => _save(minPercent: () => percent),
          ),
      ],
    );
  }
}

/// أقل ما يقبله، ومثال عليه بأرقام
class _Least extends StatefulWidget {
  const _Least(this.percent, {required this.isBusy, required this.onSave});
  final int percent;
  final bool isBusy;
  final ValueChanged<int> onSave;

  @override
  State<_Least> createState() => _LeastState();
}

class _LeastState extends State<_Least> {
  static const _example = 50000;
  late final _field = TextEditingController(text: '${widget.percent}');

  @override
  void dispose() {
    _field.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final typed = int.tryParse(_field.text) ?? 0;
    final isRight = typed >= leastPercent && typed <= mostPercent;
    return AppCard(
      spacing: 12,
      children: [
        AppField(
          'أقل ما تقبله من سعر الشحنة (%)',
          controller: _field,
          kind: FieldKind.count,
          error: isRight ? null : 'اكتب نسبة من $leastPercent إلى $mostPercent',
          onChanged: (_) => setState(() {}),
        ),
        // للتقريب السريع، والخانة لمن يريد رقماً بعينه
        Slider(
          value: typed.clamp(leastPercent, mostPercent).toDouble(),
          min: leastPercent.toDouble(),
          max: mostPercent.toDouble(),
          divisions: mostPercent - leastPercent,
          semanticFormatterCallback: (percent) => '${percent.round()}%',
          onChanged: widget.isBusy
              ? null
              : (percent) => setState(() => _field.text = '${percent.round()}'),
        ),
        if (isRight)
          Text(
            'شحنة ${formatNumber(_example)} نقبل فيها ${formatNumber(_example * typed ~/ 100)}. '
            'مرة واحدة لكل شحنة، وتجدها في ملفها.',
            style: Texts.small.copyWith(color: context.palette.muted),
          ),
        if (isRight && typed != widget.percent)
          AppButton('احفظ النسبة', isBusy: widget.isBusy, onPressed: () => widget.onSave(typed)),
      ],
    );
  }
}
