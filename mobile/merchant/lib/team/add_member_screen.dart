import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'choices.dart';
import 'owner_code.dart';
import 'team_data.dart';
import 'temporary_password.dart';
import 'work_text.dart';

enum _Step { person, job, stores, review, sent }

/// إضافة موظف: من هو، ثم عمله، ثم متجره إذا كان له أكثر من واحد، ثم جملتان عما يستطيعه
class AddMemberScreen extends ConsumerStatefulWidget {
  const AddMemberScreen({super.key});

  @override
  ConsumerState<AddMemberScreen> createState() => _AddMemberScreenState();
}

class _AddMemberScreenState extends ConsumerState<AddMemberScreen> with Submitting {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  _Step _step = _Step.person;
  MemberJob? _job;
  Set<int> _stores = {};

  /// غائبة والرسائل تعمل: يختار كلمته برمز يصله
  String? _password;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  String get _first => firstName(_name.text);

  void _go(_Step step) => setState(() => _step = step);

  bool _asksStore(Team team) => team.stores.length > 1 && !coversAccount(_job!, _job!.optional);

  void _choose(Team team, MemberJob job) => setState(() {
    _job = job;
    final asks = _asksStore(team);
    if (!asks) _stores = {for (final store in team.stores) store.id};
    _step = asks ? _Step.stores : _Step.review;
  });

  void _back(Team? team) => switch (_step) {
    _Step.person || _Step.sent => context.go('/account/team'),
    _Step.job => _go(_Step.person),
    _Step.stores => _go(_Step.job),
    _Step.review => _go(team != null && _asksStore(team) ? _Step.stores : _Step.job),
  };

  Future<void> _add() async {
    var isAdded = false;
    await submit(() async {
      isAdded = await saveWithCode(
        context,
        ref,
        why: 'تضيف $_first: ${_job!.label}',
        save: (code) async {
          final added = await ref.read(apiProvider).post('/merchant-app/team', {
            'fullName': _name.text,
            'phone': _phone.text,
            ...workBody(job: _job!, storeIds: _stores),
            'code': ?code,
          });
          _password = added['temporaryPassword'] as String?;
        },
      );
    });
    if (!mounted) return;
    if (isAdded) {
      ref.invalidate(teamProvider);
      _go(_Step.sent);
    } else if (errorOf('phone') != null || errorOf('fullName') != null) {
      _go(_Step.person);
    }
  }

  /// ربما قبل الدعوة أثناء ذلك
  void _finish() {
    ref.invalidate(teamProvider);
    context.go('/account/team');
  }

  void _again() => setState(() {
    _name.clear();
    _phone.clear();
    _job = null;
    _password = null;
    _stores = {};
    _step = _Step.person;
  });

  @override
  Widget build(BuildContext context) {
    final team = ref.watch(teamProvider);
    final asksStore = _job != null && team.hasValue && _asksStore(team.value!);
    final last = asksStore || _job == null ? 4 : 3;
    final at = _step == _Step.review ? last : _step.index + 1;
    return PopScope(
      canPop: _step == _Step.person || _step == _Step.sent,
      onPopInvokedWithResult: (didPop, _) => didPop ? null : _back(team.value),
      child: AppScreen(
        title: switch (_step) {
          _Step.person => 'من هو؟',
          _Step.job => 'ما عمل $_first؟',
          _Step.stores => 'في أي متجر؟',
          _Step.review => _name.text.trim(),
          _Step.sent => 'أُضيف إلى الفريق',
        },
        subtitle: switch (_step) {
          _Step.sent => null,
          _Step.review => '$at من $last، ${_job!.label}',
          _ => '$at من $last',
        },
        onBack: () => _back(team.value),
        footer: _footer(),
        children: [
          Loaded(
            team,
            onRetry: () => ref.invalidate(teamProvider),
            builder: (team) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              spacing: 14,
              children: _body(team),
            ),
          ),
        ],
      ),
    );
  }

  bool get _isPersonReady => _name.text.trim().length > 1 && _phone.text.length == 11;

  List<Widget> _footer() => switch (_step) {
    _Step.person => [AppButton('التالي', onPressed: _isPersonReady ? () => _go(_Step.job) : null)],
    _Step.job => const [],
    _Step.stores => [
      AppButton('التالي', onPressed: _stores.isEmpty ? null : () => _go(_Step.review)),
    ],
    _Step.review => [
      AppButton('أضف $_first', icon: LucideIcons.userPlus, isBusy: isBusy, onPressed: _add),
    ],
    _Step.sent => [
      AppButton('تم', onPressed: _finish),
      AppButton('أضف موظفاً آخر', kind: ButtonKind.quiet, onPressed: _again),
    ],
  };

  List<Widget> _body(Team team) => switch (_step) {
    _Step.person => [
      AppField(
        'الاسم',
        controller: _name,
        error: errorOf('fullName'),
        onChanged: (_) => setState(() {}),
      ),
      AppField(
        'هاتفه',
        controller: _phone,
        kind: FieldKind.phone,
        error: errorOf('phone'),
        hint: '11 رقماً ويبدأ بـ07',
        onChanged: (_) => setState(() => failure = null),
      ),
    ],
    _Step.job => [JobChoice(jobs: team.jobs, onChoose: (job) => _choose(team, job))],
    _Step.stores => [
      StoreChoice(
        stores: team.stores,
        chosen: _stores,
        onChanged: (stores) => setState(() => _stores = stores),
      ),
    ],
    _Step.review => [
      AppCard(
        spacing: 2,
        children: [
          FactRow('هاتفه', formatPhone(_phone.text)),
          FactRow('متاجره', _chosenStores(team)),
        ],
      ),
      CanAndCannot.of(_job!),
      if (coversAccount(_job!, _job!.optional))
        const Notice('يصل إلى مالك، فنطلب رمزك أنت قبل إضافته.'),
      ?failureNotice,
    ],
    _Step.sent => [
      AppCard(
        tone: CardTone.good,
        children: [
          Text('الدعوة تنتظر $_first', style: Texts.title),
          if (_password case final password?)
            TemporaryPassword(password, name: _first)
          else
            Text(
              'يفتح التطبيق ويدخل برقمه ${_phone.text}، فيصله رمز ويختار كلمة سره بنفسه. '
              'الدعوة صالحة $inviteHours ساعة.',
            ),
        ],
      ),
    ],
  };

  String _chosenStores(Team team) => storesText(coversAccount(_job!, _job!.optional), [
    for (final store in team.stores)
      if (_stores.contains(store.id)) store,
  ]);
}
