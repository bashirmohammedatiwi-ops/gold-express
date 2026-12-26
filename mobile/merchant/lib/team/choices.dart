import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

const _icons = {
  MemberJob.storeManager: LucideIcons.store,
  MemberJob.orderEntry: LucideIcons.pencil,
  MemberJob.packing: LucideIcons.packageCheck,
  MemberJob.customerService: LucideIcons.headset,
  MemberJob.accountant: LucideIcons.wallet,
  MemberJob.viewer: LucideIcons.eye,
};

/// عمل لا يُسأل صاحبه عن متجر، لأن المال للحساب كله
bool coversAccount(MemberJob job, Iterable<MemberPower> powers) =>
    job == MemberJob.accountant || powers.contains(MemberPower.moneyUse);

class JobChoice extends StatelessWidget {
  const JobChoice({super.key, required this.jobs, required this.chosen, required this.onChoose});
  final List<MemberJob> jobs;
  final MemberJob? chosen;
  final ValueChanged<MemberJob> onChoose;

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final job in jobs)
      LineRow(
        title: job.label,
        note: job.can,
        mark: Icon(_icons[job], size: 26),
        aside: job == chosen ? Icon(LucideIcons.check, color: context.palette.good) : null,
        onTap: () => onChoose(job),
      ),
  ]);
}

class StoreChoice extends StatelessWidget {
  const StoreChoice({
    super.key,
    required this.stores,
    required this.chosen,
    required this.onChanged,
  });
  final List<MemberStore> stores;
  final Set<int> chosen;
  final ValueChanged<Set<int>> onChanged;

  void _flip(int id) => onChanged(chosen.contains(id) ? chosen.difference({id}) : {...chosen, id});

  @override
  Widget build(BuildContext context) => AppCard.rows([
    for (final store in stores)
      Semantics(
        checked: chosen.contains(store.id),
        child: LineRow(
          title: store.name,
          aside: Icon(
            chosen.contains(store.id) ? LucideIcons.squareCheckBig : LucideIcons.square,
            color: context.palette.link,
          ),
          onTap: () => _flip(store.id),
        ),
      ),
  ]);
}
