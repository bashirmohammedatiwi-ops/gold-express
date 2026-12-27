import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../team/owner_code.dart';
import '../team/work_text.dart';
import 'link_data.dart';

const _does = 'يرسل الشحنات باسمك ويطلب المندوب، ويرى شحناتك وزبائنك وكشوفك ويفتح القضايا';
const _doesNot = 'يطلب مالك، أو يوافق على تخفيض';

/// منصة تريد أن تعمل باسم هذا الحساب، وتنتظر صاحبه
class PartnerAskCard extends ConsumerStatefulWidget {
  const PartnerAskCard(this.ask, {super.key});
  final PartnerAsk ask;

  @override
  ConsumerState<PartnerAskCard> createState() => _PartnerAskCardState();
}

class _PartnerAskCardState extends ConsumerState<PartnerAskCard> with Submitting {
  String get _name => widget.ask.partnerName;

  Future<void> _send(Map<String, Object?> answer, String said) async {
    await ref.read(apiProvider).post('/merchant-app/partner-asks/${widget.ask.id}/answer', answer);
    ref.invalidate(keysProvider);
    if (mounted) showToast(context, said);
  }

  Future<void> _agree() => submit(
    () => confirmWithCode(
      context,
      ref,
      why: 'توافق على العمل باسمك: $_name',
      save: (code) => _send({'agree': true, 'code': code}, 'سمحت بالعمل باسمك: $_name'),
    ),
  );

  Future<void> _refuse() => submit(() => _send({'agree': false}, 'لم توافق'));

  @override
  Widget build(BuildContext context) => AppCard(
    children: [
      const Text('شريك يطلب العمل باسمك', style: Texts.title),
      Text(_name, style: Texts.strong),
      const Text('$_does. ولا $_doesNot. تخرج منه متى شئت.'),
      ?failureNotice,
      Row(
        spacing: 10,
        children: [
          Expanded(
            child: AppButton('أوافق', isBusy: isBusy, onPressed: _agree),
          ),
          Expanded(
            child: AppButton(
              'لا أوافق',
              kind: ButtonKind.plain,
              onPressed: isBusy ? null : _refuse,
            ),
          ),
        ],
      ),
    ],
  );
}

/// الشريك بعد الموافقة. مفتاحه وإعداداته في نظامه، ولصاحب الحساب أن يخرج منه
class PartnerScreen extends ConsumerStatefulWidget {
  const PartnerScreen(this.item, {super.key});
  final MerchantKey item;

  @override
  ConsumerState<PartnerScreen> createState() => _PartnerScreenState();
}

class _PartnerScreenState extends ConsumerState<PartnerScreen> with Submitting {
  MerchantKey get _item => widget.item;

  Future<void> _resume() async {
    if (await submit(() => ref.read(apiProvider).post(keyPath(_item.id, 'resume')))) {
      ref.invalidate(keysProvider);
    }
  }

  Future<void> _leave() async {
    final isSure = await showSheet<bool>(
      context,
      title: 'تخرج من ${_item.name}؟',
      child: _LeaveQuestion(_item),
    );
    if (isSure != true) return;
    if (!await submit(() => ref.read(apiProvider).post(keyPath(_item.id, 'stop')))) return;
    ref.invalidate(keysProvider);
    if (!mounted) return;
    showToast(context, 'خرجت من ${_item.name}');
    context.go('/account/link');
  }

  @override
  Widget build(BuildContext context) => AppScreen(
    title: _item.name,
    subtitle: 'شريك يعمل باسمك منذ ${formatMoment(_item.createdAt)}',
    onBack: () => context.go('/account/link'),
    onRefresh: () => ref.refresh(keysProvider.future),
    footer: [
      if (_item.pausedAt != null)
        AppButton('أعده للعمل', kind: ButtonKind.gold, isBusy: isBusy, onPressed: _resume),
    ],
    children: [
      if (_item.pausedAt != null)
        const Notice(
          'أرسل باسمك أكثر من المعتاد بكثير، فأوقفناه حتى تتأكد. إذا لم تكن شحناتك، اخرج منه.',
          tone: Tone.bad,
        ),
      ?failureNotice,
      const CanAndCannot(can: _does, cannot: _doesNot),
      AppButton(
        'اخرج منه',
        icon: LucideIcons.logOut,
        kind: ButtonKind.danger,
        isBusy: isBusy,
        onPressed: _leave,
      ),
    ],
  );
}

class _LeaveQuestion extends StatelessWidget {
  const _LeaveQuestion(this.item);
  final MerchantKey item;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      Text(
        'لا يرسل باسمك ولا يرى شحناتك بعد الآن. حسابك يبقى لك، وشحناتك الجارية تكمل طريقها.'
        '${item.takesMoney ? '' : ' ومالك يخرج لك كما كان.'}',
      ),
      if (item.takesMoney)
        Notice(
          'مالك يستلمه ${item.name} حسب اتفاقنا معه، ويبقى كذلك بعد خروجك حتى تفصله الإدارة. '
          'سنخبرها بخروجك، وتستطيع أن تتصل بفرعك.',
          tone: Tone.warn,
        ),
      AppButton(
        'اخرج منه',
        icon: LucideIcons.logOut,
        kind: ButtonKind.danger,
        onPressed: () => Navigator.pop(context, true),
      ),
      AppButton('إلغاء', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context, false)),
    ],
  );
}
