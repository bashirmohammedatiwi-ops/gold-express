import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

import '../shipments/pay_lines.dart';

/// كيف يصير ما دفعه الزبون مالاً في يد التاجر
Future<void> showHowCounted(BuildContext context) => showSheet<void>(
  context,
  title: 'كيف نحسب الصافي لك؟',
  child: Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      const Text(
        'المبلغ الذي يدفعه الزبون، ننقص منه أجرة التوصيل، والباقي لك. مثال:',
        style: Texts.body,
      ),
      const AppCard(children: [PayLines(pays: 35000, fee: 5000)]),
      const SectionTitle('متى يصير المبلغ جاهزاً؟'),
      const NumberedSteps([
        NumberedStep('الزبون يستلم ويدفع', state: StepMark.later, note: 'المبلغ عند المندوب'),
        NumberedStep('المندوب يسلّم النقد إلى الفرع', state: StepMark.later, note: 'في نهاية يومه'),
        NumberedStep('المبلغ جاهز لك', state: StepMark.later, note: 'تطلبه من شاشة «المال»'),
      ]),
      Text(
        'وإذا لم يستلم الزبون طلبه، لا يُؤخذ منه مبلغ.',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
    ],
  ),
);
