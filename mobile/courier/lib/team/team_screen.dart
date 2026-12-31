import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../day/day_figures.dart';
import '../day/day_sync.dart';
import '../day/while_shown.dart';
import '../day/work_day.dart';
import '../reach.dart';
import '../store/kept_lists.dart';

/// المندوب الرئيسي ومن تحته: ما مع كل واحد، ويعطيه قسماً مما معه أو يستعيده
class TeamScreen extends ConsumerStatefulWidget {
  const TeamScreen({super.key});

  @override
  ConsumerState<TeamScreen> createState() => _TeamScreenState();
}

class _TeamScreenState extends ConsumerState<TeamScreen> with WhileShown {
  @override
  Duration get every => const Duration(seconds: 30);

  @override
  void onEach() => ref.read(daySyncProvider.notifier).now();

  @override
  void initState() {
    super.initState();
    unawaited(Future(onEach));
  }

  @override
  Widget build(BuildContext context) {
    final members = ref.watch(teamProvider).value.members;
    final mayGive = ref.watch(workDayProvider)?.toVisit.isNotEmpty ?? false;
    return AppScreen(
      title: 'مندوبون يعملون معي',
      subtitle: 'نقدهم كلهم عليك',
      onBack: () => context.go('/account'),
      onRefresh: ref.read(daySyncProvider.notifier).now,
      footer: [
        if (members.isNotEmpty)
          AppButton(
            'أستعيد شحنات بالمسح',
            icon: LucideIcons.scanBarcode,
            kind: ButtonKind.plain,
            onPressed: () => context.go('/account/team/take'),
          ),
      ],
      children: [
        if (members.isEmpty)
          const AppCard(
            children: [Text('لا أحد يعمل تحتك الآن. مشرف الفرع هو من يضيف إليك مندوباً.')],
          ),
        for (final member in members) _Member(member, mayGive: mayGive),
      ],
    );
  }
}

class _Member extends StatelessWidget {
  const _Member(this.member, {required this.mayGive});
  final CourierTeamMember member;

  /// لم يبق معه ما يعطيه، فلا يفتح شاشة فارغة
  final bool mayGive;

  @override
  Widget build(BuildContext context) {
    final CourierTeamMember(:courierId, :courierName, :state, :held, :delivered, :cash) = member;
    return AppCard(
      children: [
        Row(
          spacing: 10,
          children: [
            Expanded(child: Text(courierName, style: Texts.title)),
            Pill(state.label, tone: state == DayState.working ? PillTone.good : PillTone.plain),
          ],
        ),
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FactLine('معه الآن', held == 0 ? 'لا شيء' : countParcels(held)),
            FactLine('سلّم اليوم', '$delivered'),
            FactLine('نقده الذي عليك', formatNumber(cash)),
          ],
        ),
        Row(
          spacing: 10,
          children: [
            Expanded(child: CallButton('اتصل', member.phone)),
            if (mayGive)
              Expanded(
                child: AppButton(
                  'أعطه',
                  icon: LucideIcons.packagePlus,
                  onPressed: () => context.go('/account/team/give/$courierId'),
                ),
              ),
          ],
        ),
      ],
    );
  }
}
