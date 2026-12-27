import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// ما يفعله كل عمل بكلمتين. وتفصيله في شاشة المراجعة
const _jobs = {
  MemberJob.storeManager: (LucideIcons.store, 'كل عمل متجره'),
  MemberJob.orderEntry: (LucideIcons.pencil, 'ينشئ ويعدّل'),
  MemberJob.packing: (LucideIcons.packageCheck, 'يطبع ويسلّم'),
  MemberJob.customerService: (LucideIcons.headset, 'يتابع ويغيّر الموعد'),
  MemberJob.accountant: (LucideIcons.wallet, 'الرصيد والكشوف'),
  MemberJob.viewer: (LucideIcons.eye, 'يرى فقط'),
};

/// عمل لا يُسأل صاحبه عن متجر، لأن المال للحساب كله
bool coversAccount(MemberJob job, Iterable<MemberPower> powers) =>
    job == MemberJob.accountant || powers.contains(MemberPower.moneyUse);

class JobChoice extends StatelessWidget {
  const JobChoice({super.key, required this.jobs, this.chosen, required this.onChoose});
  final List<MemberJob> jobs;

  /// عمله الآن. غائب لموظف جديد
  final MemberJob? chosen;
  final ValueChanged<MemberJob> onChoose;

  @override
  Widget build(BuildContext context) => TileGrid([
    for (final job in jobs)
      if (_jobs[job] case (final icon, final note))
        ChoiceTile(
          job.label,
          note: job == chosen ? 'عمله الآن' : note,
          icon: icon,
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
