import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

extension CompensationTone on OwnCompensationState {
  /// ذهبي لما ينتظره هو، ومفرغ لما هو عندنا
  Tone get tone => switch (this) {
    OwnCompensationState.answer || OwnCompensationState.found => Tone.warn,
    OwnCompensationState.paid || OwnCompensationState.returned => Tone.good,
    OwnCompensationState.refused => Tone.bad,
    OwnCompensationState.counting ||
    OwnCompensationState.objected ||
    OwnCompensationState.unknown => Tone.neutral,
  };
}

class CompensationRow extends StatelessWidget {
  const CompensationRow(this.compensation, {super.key});
  final OwnCompensation compensation;

  @override
  Widget build(BuildContext context) {
    final OwnCompensation(:amount, :decidedAt, :reason, :state) = compensation;
    return LineRow(
      title: compensation.recipientName ?? compensation.number,
      detail: [inOrderWords(reason.label), state.label].join('، '),
      note: decidedAt == null ? null : 'القرار ${formatMoment(decidedAt)}',
      mark: Dot(state.tone),
      aside: amount == null ? null : Text(formatNumber(amount), style: Texts.strong),
      onTap: () => context.push('/help/compensations/${compensation.id}'),
    );
  }
}

String decisionTitle(OwnCompensation compensation) => switch (compensation) {
  OwnCompensation(state: OwnCompensationState.found) => 'وجدنا طلبك بعد تعويضه',
  OwnCompensation(:final amount?) => 'قررنا تعويضك ${formatNumber(amount)}',
  _ => 'قررنا تعويضكم',
};

/// قرار ينتظر جواب التاجر. من لا يجيب عنه يعرف ممن الجواب
class DecisionCard extends StatelessWidget {
  const DecisionCard(this.compensation, {super.key});
  final OwnCompensation compensation;

  @override
  Widget build(BuildContext context) {
    final OwnCompensation(:id, :reason, :recipientName, :number, :state, :waitsForName) =
        compensation;
    final about = '${inOrderWords(reason.label)}، ${recipientName ?? number}.';
    return InkWell(
      borderRadius: Shape.card,
      onTap: () => context.push('/help/compensations/$id'),
      child: AppCard(
        tone: waitsForName == null ? CardTone.waiting : CardTone.plain,
        spacing: 4,
        children: [
          Row(
            children: [
              Expanded(child: Text(decisionTitle(compensation), style: Texts.title)),
              const Icon(LucideIcons.chevronLeft, size: 22),
            ],
          ),
          Text(about),
          Text(switch ((waitsForName, state)) {
            (final name?, _) => 'ينتظر رد $name',
            (_, OwnCompensationState.found) => 'ننتظر: تسترجعها أو تحتفظ بالمبلغ',
            _ => 'ننتظر: تقبل أو تعترض',
          }),
        ],
      ),
    );
  }
}
