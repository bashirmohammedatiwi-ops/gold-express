import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../money/money_data.dart';
import '../session/me.dart';
import 'choices.dart';
import 'discount_limits.dart';
import 'owner_code.dart';
import 'team_data.dart';
import 'team_screen.dart';
import 'temporary_password.dart';
import 'work_text.dart';

/// ملف موظف: حاله، وعمله، وما فُتح له. الصلاحيات مطوية لأن العمل الجاهز يكفي أغلب التجار
class MemberScreen extends ConsumerWidget {
  const MemberScreen(this.id, {super.key});
  final int id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final team = ref.watch(teamProvider);
    final member = team.value?.members.where((one) => one.id == id).firstOrNull;
    if (member != null && member.canManage) return _MemberFile(member, team.value!);
    return AppScreen(
      title: 'موظف',
      onBack: () => context.go('/account/team'),
      children: [
        Loaded(
          team,
          onRetry: () => ref.invalidate(teamProvider),
          builder: (_) => const AppCard(children: [Text('هذا الموظف ليس في الفريق الذي تديره.')]),
        ),
      ],
    );
  }
}

class _MemberFile extends ConsumerStatefulWidget {
  const _MemberFile(this.member, this.team);
  final TeamMember member;
  final Team team;

  @override
  ConsumerState<_MemberFile> createState() => _MemberFileState();
}

class _MemberFileState extends ConsumerState<_MemberFile> with Submitting {
  TeamMember get _member => widget.member;
  bool get _isGiven => widget.team.codeFrom != CodeSource.message;
  String get _first => firstName(_member.fullName);

  /// عمله كما هو الآن، وما يتغير منه يوضع فوقه
  Map<String, Object?> get _same => workBody(
    job: _member.job,
    storeIds: _member.stores.map((store) => store.id),
    powers: _member.powers,
    onlyOwn: _member.onlyOwn,
    discountPerShipment: _member.discountPerShipment,
    discountPerDay: _member.discountPerDay,
  );

  Future<void> _change(Map<String, Object?> work, {required String why, String? said}) async {
    var isSaved = false;
    await submit(() async {
      isSaved = await saveWithCode(
        context,
        ref,
        why: why,
        save: (code) => ref.read(apiProvider).put('/merchant-app/team/${_member.id}', {
          'fullName': _member.fullName,
          ...work,
          'code': ?code,
        }),
      );
    });
    if (isSaved) _done(said ?? 'حُفظ');
  }

  Future<void> _step(String path, String said) async {
    final isDone = await submit(
      () => ref.read(apiProvider).post('/merchant-app/team/${_member.id}/$path'),
    );
    if (isDone) _done(said);
  }

  /// والرسائل مغلقة: كلمة جديدة لمن نسي كلمته أو لم يدخل بعد
  Future<void> _givePassword() async {
    late String password;
    final isGiven = await submit(() async {
      final given = await ref.read(apiProvider).post('/merchant-app/team/${_member.id}/password');
      password = given['temporaryPassword'] as String;
    });
    if (!isGiven || !mounted) return;
    ref.invalidate(teamProvider);
    await showSheet<void>(
      context,
      title: 'كلمة $_first المؤقتة',
      child: TemporaryPassword(password, name: _first),
    );
  }

  void _done(String said) {
    if (!mounted) return;
    ref.invalidate(teamProvider);
    // طلب المال الذي أرسله قد يتوقف مع عمله
    refreshMoney(ref);
    showToast(context, said);
  }

  Future<void> _pickJob() async {
    final job = await showSheet<MemberJob>(
      context,
      title: 'ما عمل $_first؟',
      child: JobChoice(
        jobs: widget.team.jobs,
        chosen: _member.job,
        onChoose: (job) => Navigator.pop(context, job),
      ),
    );
    if (job == null || job == _member.job || !mounted) return;
    final isSure = await showSheet<bool>(
      context,
      title: 'يصير $_first: ${job.label}',
      child: _NewJob(job),
    );
    if (isSure != true) return;
    // الصلاحيات والحدود تعود إلى أصل العمل الجديد
    final stores = _member.allStores ? widget.team.stores : _member.stores;
    await _change(
      workBody(job: job, storeIds: stores.map((store) => store.id)),
      why: 'يصير $_first: ${job.label}',
      said: 'صار $_first: ${job.label}',
    );
  }

  void _pickStores() => showSheet<void>(
    context,
    title: 'المتاجر',
    child: _StoresForm(
      stores: widget.team.stores,
      chosen: {for (final store in _member.stores) store.id},
      onSave: (stores) => _change({..._same, 'storeIds': stores}, why: 'متاجر $_first'),
    ),
  );

  void _flip(MemberPower power, bool isOn) {
    final powers = {..._member.powers};
    isOn ? powers.add(power) : powers.remove(power);
    // من فُتح له المال يرى كل المتاجر، ومن أُغلق عنه يعود إلى ما يختاره له صاحب الحساب
    final stores = _member.allStores ? widget.team.stores : _member.stores;
    _change({
      ..._same,
      'powers': [for (final one in powers) one.code],
      'storeIds': [for (final store in stores) store.id],
    }, why: 'تفتح لـ$_first: ${power.label}');
  }

  @override
  Widget build(BuildContext context) {
    final (tone, state) = stateOf(_member);
    final isStopped = _member.state == TeamMemberState.stopped;
    final isOwner = ref.watch(nowProvider).can(MemberPower.accountOwn);
    final isWaiting =
        _member.state == TeamMemberState.invited || _member.state == TeamMemberState.inviteEnded;
    return AppScreen(
      title: _member.fullName,
      subtitle: '${_member.job.label}، ${formatPhone(_member.phone)}',
      onBack: () => context.go('/account/team'),
      onRefresh: () => ref.refresh(teamProvider.future),
      footer: [
        if (isStopped)
          AppButton(
            'أعد $_first للعمل',
            icon: LucideIcons.userCheck,
            isBusy: isBusy,
            onPressed: () => _step('resume', 'يدخل $_first من جديد'),
          )
        else
          AppButton(
            isWaiting ? 'ألغِ الدعوة' : 'أوقف $_first الآن',
            icon: LucideIcons.ban,
            kind: ButtonKind.danger,
            isBusy: isBusy,
            onPressed: () => _step(
              'stop',
              isWaiting ? 'أُلغيت الدعوة' : 'أُخرج حساب ${_member.fullName} من كل الأجهزة',
            ),
          ),
      ],
      children: [
        AppCard.rows([
          LineRow(
            title: state,
            mark: Dot(tone),
            aside: isWaiting && !_isGiven
                ? AppButton(
                    'أعد الدعوة',
                    kind: ButtonKind.quiet,
                    isSmall: true,
                    onPressed: () => _step('invite', 'الدعوة صالحة $inviteHours ساعة أخرى'),
                  )
                : null,
          ),
          if (!isStopped) ...[
            LineRow(
              title: 'غيّر العمل',
              note: _member.job.label,
              mark: const DiamondIcon(LucideIcons.briefcase),
              onTap: _pickJob,
            ),
            if (widget.team.stores.length > 1 && !_member.allStores)
              LineRow(
                title: 'غيّر المتاجر',
                note: storesText(false, _member.stores),
                mark: const DiamondIcon(LucideIcons.store),
                onTap: _pickStores,
              ),
          ],
          if (_isGiven && !isStopped)
            LineRow(
              title: 'أعطه كلمة جديدة',
              note: isWaiting ? 'ومعها دعوة ليوم آخر' : 'بدل كلمة منسية. وتُغلق الجلسات المفتوحة',
              mark: const DiamondIcon(LucideIcons.keyRound),
              onTap: isBusy ? null : _givePassword,
            ),
          if (isOwner)
            LineRow(
              title: 'سجل العمل',
              mark: const DiamondIcon(LucideIcons.history),
              onTap: () => context.go('/account/team/${_member.id}/log'),
            ),
        ]),
        ?failureNotice,
        if (!isStopped) CanAndCannot(can: _member.canText, cannot: _member.cannotText),
        if (!isStopped && isOwner) _powers(),
      ],
    );
  }

  Widget _powers() => Disclosure(
    'صلاحيات أخرى',
    children: [
      AppCard(
        padding: const EdgeInsets.symmetric(vertical: 6),
        spacing: 0,
        children: [
          for (final power in MemberJob.owner.optional)
            SwitchListTile(
              title: Text(power.label),
              value: _member.powers.contains(power),
              onChanged: isBusy ? null : (isOn) => _flip(power, isOn),
            ),
          SwitchListTile(
            title: const Text('يرى طلباته هو فقط'),
            subtitle: const Text('ولا يرى طلبات زملائه'),
            value: _member.onlyOwn,
            onChanged: isBusy
                ? null
                : (isOn) => _change({..._same, 'onlyOwn': isOn}, why: 'طلبات $_first'),
          ),
        ],
      ),
      if (_member.powers.contains(MemberPower.amountApprove)) ...[
        const SizedBox(height: 14),
        DiscountLimits(
          key: ValueKey((_member.discountPerShipment, _member.discountPerDay)),
          member: _member,
          isBusy: isBusy,
          onSave: (perShipment, perDay) => _change({
            ..._same,
            'discountPerShipment': perShipment,
            'discountPerDay': perDay,
          }, why: 'ترفع حد $_first'),
        ),
      ],
    ],
  );
}

/// ما يفتحه العمل الجديد وما يغلقه، قبل أن يُحفظ
class _NewJob extends StatelessWidget {
  const _NewJob(this.job);
  final MemberJob job;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      CanAndCannot.of(job),
      Text(
        'ما فتحته أو أغلقته بنفسك من قبل يعود إلى أصل هذا العمل.',
        style: Texts.small.copyWith(color: context.palette.muted),
      ),
      AppButton('غيّر العمل', onPressed: () => Navigator.pop(context, true)),
    ],
  );
}

class _StoresForm extends StatefulWidget {
  const _StoresForm({required this.stores, required this.chosen, required this.onSave});
  final List<MemberStore> stores;
  final Set<int> chosen;
  final ValueChanged<List<int>> onSave;

  @override
  State<_StoresForm> createState() => _StoresFormState();
}

class _StoresFormState extends State<_StoresForm> {
  late Set<int> _chosen = widget.chosen;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      StoreChoice(
        stores: widget.stores,
        chosen: _chosen,
        onChanged: (stores) => setState(() => _chosen = stores),
      ),
      AppButton(
        'احفظ',
        onPressed: _chosen.isEmpty
            ? null
            : () {
                Navigator.pop(context);
                widget.onSave([..._chosen]);
              },
      ),
    ],
  );
}
