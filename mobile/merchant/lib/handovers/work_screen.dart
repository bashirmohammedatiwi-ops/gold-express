import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../team/work_text.dart';
import 'handover_data.dart';
import 'packing_card.dart';
import 'tasks.dart';

/// أول شاشة من يجهّز ويسلّم: العمل الأقرب وقتاً كبيراً، وما بعده تحته
class WorkScreen extends ConsumerWidget {
  const WorkScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    return AppScreen(
      title: 'عملك اليوم',
      subtitle: '${firstName(now.fullName)}، ${storesText(now.allStores, now.stores)}',
      onRefresh: () => ref.refresh(handoverWorkProvider.future),
      children: [
        Loaded(
          ref.watch(handoverWorkProvider),
          onRetry: () => ref.invalidate(handoverWorkProvider),
          builder: _Tasks.new,
        ),
      ],
    );
  }
}

class _Tasks extends StatelessWidget {
  const _Tasks(this.work);
  final OwnHandoverWork work;

  @override
  Widget build(BuildContext context) {
    final tasks = tasksIn(work);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        for (final one in work.packing) PackingCard(one, key: ValueKey(one.id)),
        if (tasks.isEmpty && work.packing.isEmpty)
          const Milestone('لا شيء ينتظرك الآن', stamp: Stamp())
        else if (tasks.isNotEmpty)
          _First(tasks.first),
        if (tasks.length > 1)
          TileGrid([
            for (final task in tasks.skip(1))
              ChoiceTile(
                task.name,
                count: task.count,
                note: task.detail,
                icon: task.icon,
                onTap: () => context.push(task.path),
              ),
          ]),
        ToCheckRows(work.toCheck),
        AwaitingRows(awaitingIn(work)),
      ],
    );
  }
}

/// شريط ذهبي كله زر: من يحمل كرتوناً لا يبحث عن زر داخله
class _First extends StatelessWidget {
  const _First(this.task);
  final HandoverTask task;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      button: true,
      child: Material(
        color: Palette.gold,
        borderRadius: context.shape.card,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          // لون المرور يُبهت الذهبي
          hoverColor: Colors.transparent,
          onTap: () => context.push(task.path),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 16),
            child: Row(
              spacing: 14,
              children: [
                Icon(task.icon, size: 30, color: Palette.onGold),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${task.title}، ${task.action}',
                        style: Texts.strong.copyWith(fontSize: 19, color: Palette.onGold),
                      ),
                      Text(task.detail, style: Texts.body.copyWith(color: Palette.onGold)),
                    ],
                  ),
                ),
                const Icon(LucideIcons.chevronLeft, size: 24, color: Palette.onGold),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

/// رواجع كتب موظفنا اسم من استلمها. يراجعها صاحبها ما دام له أن يعترض
class ToCheckRows extends StatelessWidget {
  const ToCheckRows(this.returns, {super.key});
  final List<OwnHandoverRow> returns;

  @override
  Widget build(BuildContext context) => returns.isEmpty
      ? const SizedBox.shrink()
      : AppCard.rows([
          for (final one in returns)
            LineRow(
              title: 'رواجع استلمها ${one.confirmedByName}: ${formatNumber(one.count)}',
              note: [
                'بلا تطبيق. راجعها قبل ${formatMoment(one.objectBy!)}',
                ?one.storeName,
              ].join('، '),
              mark: const Dot(Tone.warn),
              onTap: () => context.push('/handovers/${one.id}'),
            ),
        ]);
}

/// طُلب المندوب، ولا شيء عليه حتى يصل
class AwaitingRows extends StatelessWidget {
  const AwaitingRows(this.places, {super.key});
  final List<OwnPickupPlace> places;

  @override
  Widget build(BuildContext context) => places.isEmpty
      ? const SizedBox.shrink()
      : AppCard.rows([
          for (final place in places)
            LineRow(
              title: pickupText(place.pickup!),
              note: [?place.storeName, 'جاهزة: ${formatNumber(place.ready)}'].join('، '),
              mark: Dot(place.pickup!.isLate ? Tone.bad : Tone.good),
              onTap: () => context.push(batchPath(place.storeId)),
            ),
        ]);
}
