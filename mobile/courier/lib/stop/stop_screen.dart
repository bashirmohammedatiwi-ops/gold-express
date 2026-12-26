import 'dart:async';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../day/stop_rows.dart';
import '../day/work_day.dart';
import '../location.dart';
import '../store/phone_store.dart';
import 'back_card.dart';
import 'change_card.dart';
import 'proof_card.dart';
import 'proofing.dart';
import 'record.dart';

/// عند باب الزبون: كم يأخذ منه، ومن هو وأين، وزر واحد باسم المبلغ
class StopScreen extends ConsumerStatefulWidget {
  const StopScreen(this.number, {super.key});
  final String number;

  @override
  ConsumerState<StopScreen> createState() => _StopScreenState();
}

class _StopScreenState extends ConsumerState<StopScreen> with Recording {
  /// الشاشة التالية تُفتح تحت إصبعه، فلا تُسجل ضغطة في ثانيتها الأولى
  static const _settle = Duration(seconds: 1);

  bool _isSettled = false;
  late final Timer _settling = Timer(_settle, () => _isSettled = true);

  @override
  void initState() {
    super.initState();
    _settling;
    // يبدأ البحث عن القمر عند الباب، فيكون جاهزاً عندما يسجل
    unawaited(ref.read(locateProvider)(undoTime));
  }

  @override
  void dispose() {
    _settling.cancel();
    super.dispose();
  }

  Future<void> _deliver(WorkStop stop, TakenPhoto? photo) async {
    if (!_isSettled) return;
    await record(stop, CourierResult.deliver, collected: stop.amount, photos: [?photo]);
  }

  /// لا تُحسب محاولة، وتعود الليلة إلى المخزن
  void _giveUp(WorkStop stop) =>
      record(stop, CourierResult.failAttempt, reason: FailureReason.noCode);

  void _open(String path) => context.go('/day/${widget.number}/$path');

  @override
  Widget build(BuildContext context) => OfStop(
    widget.number,
    builder: (context, day, stop) {
      final amount = stop.amount;
      final isFree = !stop.isChanged;
      final isOpen = stop.state == StopState.toVisit;
      final proofing = ref.watch(proofingProvider(stop.number));
      final missing = proofing.missing(stop.stop.proof.need, stop.stop.proof.code);
      final wantsPhoto = missing == Missing.codeOrPhoto || missing == Missing.photoToo;
      return AppScreen(
        title: stop.area,
        subtitle: 'بقيت ${day.toVisit.length}',
        onBack: () => context.go('/day'),
        below: _ToTake(amount),
        footer: [
          if (stop.mayDeliver && wantsPhoto)
            AppButton(
              'صوّر التسليم أولاً',
              icon: LucideIcons.camera,
              onPressed: isFree ? ref.read(proofingProvider(stop.number).notifier).take : null,
            )
          else if (stop.mayDeliver)
            AppButton(
              amount == 0 ? 'سلّمتها، بلا نقد' : 'استلمت ${formatNumber(amount)}',
              kind: ButtonKind.gold,
              icon: LucideIcons.check,
              onPressed: isFree && missing == Missing.nothing
                  ? () => _deliver(stop, proofing.photo)
                  : null,
            ),
          if (stop.mayDeliver)
            Row(
              spacing: 10,
              children: [
                if (isOpen)
                  Expanded(
                    child: AppButton(
                      'لم تُسلَّم',
                      kind: ButtonKind.plain,
                      onPressed: isFree ? () => _open('fail') : null,
                    ),
                  ),
                Expanded(
                  child: AppButton(
                    'شيء مختلف',
                    kind: ButtonKind.plain,
                    onPressed: isFree ? () => _open('different') : null,
                  ),
                ),
              ],
            ),
        ],
        children: [
          if (!isOpen) _WhyNotOpen(stop),
          if (stop.isChanged) ChangeCard(stop),
          if (stop.heard case final heard? when heard.back == null && isFree)
            Notice('وافق التاجر على ${formatNumber(heard.amount)}', tone: Tone.good),
          if (stop.back case final back? when stop.mayDeliver && isFree) BackCard(stop, back),
          _Customer(stop, maxVisits: day.server.maxVisits),
          if (proofing.photo case final photo?)
            _Taken(photo, onRetake: ref.read(proofingProvider(stop.number).notifier).take),
          if (stop.stop.proof.need != ProofNeed.none &&
              missing == Missing.nothing &&
              (proofing.code ?? stop.stop.proof.code) != null)
            const Notice('الرمز صحيح', tone: Tone.good),
          if (stop.mayDeliver && isFree && missing != Missing.nothing)
            ProofCard(
              stop.number,
              missing: missing,
              branchPhone: day.server.branchPhone,
              onGiveUp: () => _giveUp(stop),
            ),
          _About(stop.stop, maxVisits: day.server.maxVisits),
        ],
      );
    },
  );
}

class _Taken extends StatelessWidget {
  const _Taken(this.photo, {required this.onRetake});
  final TakenPhoto photo;
  final VoidCallback onRetake;

  @override
  Widget build(BuildContext context) => AppCard(
    children: [
      Row(
        spacing: 14,
        children: [
          PhotoTile(AsyncData(photo.bytes), label: 'صورة التسليم'),
          const Expanded(child: Text('صورة التسليم', style: Texts.strong)),
          AppButton('أعدها', kind: ButtonKind.quiet, isSmall: true, onPressed: onRetake),
        ],
      ),
    ],
  );
}

class _ToTake extends StatelessWidget {
  const _ToTake(this.amount);
  final int amount;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          amount == 0 ? 'مدفوعة مسبقاً' : 'خذ من الزبون',
          style: Texts.body.copyWith(color: Palette.onHeroMuted),
        ),
        Text(
          amount == 0 ? 'بلا نقد' : formatNumber(amount),
          style: Texts.figure.copyWith(fontSize: 50, color: Palette.onHero),
        ),
      ],
    ),
  );
}

/// فتحها من بين ما انتهى أو ينتظر، فيعرف حالها قبل أن يعمل
class _WhyNotOpen extends StatelessWidget {
  const _WhyNotOpen(this.stop);
  final WorkStop stop;

  @override
  Widget build(BuildContext context) {
    final result = stop.resultText;
    return Notice(switch (stop.state) {
      StopState.offered => 'وافق على قائمتك أولاً.',
      StopState.returning => 'لا تُسلَّم. تعود إلى المخزن.',
      StopState.later => 'ليست في قائمة اليوم. ${result ?? ''}',
      _ => 'سجلت عليها: ${result ?? 'لم تُسلَّم'}. إذا عدت إليه وسلّمتها سجّل التسليم.',
    });
  }
}

class _Customer extends StatelessWidget {
  const _Customer(this.stop, {required this.maxVisits});
  final WorkStop stop;
  final int maxVisits;

  void _call() => launchUrl(Uri(scheme: 'tel', path: stop.stop.phone));

  void _map() => launchUrl(
    Uri.https('www.google.com', '/maps/search/', {
      'api': '1',
      'query': [stop.stop.address, stop.area, stop.stop.governorate.label].join('، '),
    }),
    mode: LaunchMode.externalApplication,
  );

  @override
  Widget build(BuildContext context) {
    final CourierStop(:address, :notes, :allowOpen) = stop.stop;
    return AppCard(
      spacing: 14,
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(stop.name, style: Texts.title),
            Text(address, style: Texts.strong.copyWith(fontWeight: FontWeight.w500)),
            StopPills(stop.stop, maxVisits: maxVisits),
          ],
        ),
        Row(
          spacing: 10,
          children: [
            Expanded(
              child: AppButton('اتصال', icon: LucideIcons.phone, onPressed: _call),
            ),
            Expanded(
              child: AppButton(
                'خريطة',
                kind: ButtonKind.plain,
                icon: LucideIcons.mapPin,
                onPressed: _map,
              ),
            ),
          ],
        ),
        if (notes != null) _Remark(LucideIcons.stickyNote, notes),
        _Remark(
          allowOpen ? LucideIcons.packageOpen : LucideIcons.package,
          allowOpen ? 'يُسمح بفتحها قبل الدفع' : 'لا تُفتح قبل الدفع',
        ),
      ],
    );
  }
}

class _Remark extends StatelessWidget {
  const _Remark(this.icon, this.text);
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    spacing: 10,
    children: [
      Icon(icon, size: 22),
      Expanded(child: Text(text)),
    ],
  );
}

/// ما يحتاجه أحياناً، ومطوي حتى يطلبه
class _About extends StatelessWidget {
  const _About(this.stop, {required this.maxVisits});
  final CourierStop stop;
  final int maxVisits;

  static const _iraq = '964';

  void _whatsApp() => launchUrl(
    Uri.https('wa.me', '/$_iraq${stop.phone.substring(1)}'),
    mode: LaunchMode.externalApplication,
  );

  @override
  Widget build(BuildContext context) => Disclosure(
    'رقم الشحنة والمتجر',
    children: [
      AppCard.rows([
        LineRow(label: 'رقم الشحنة', title: stop.number),
        LineRow(label: 'المتجر', title: stop.storeName ?? stop.merchantName),
        LineRow(
          label: 'فيها',
          title: stop.description ?? 'لم يكتبه التاجر',
          note: stop.pieces > 1 ? '${stop.pieces} قطع' : null,
        ),
        LineRow(label: 'الزيارة', title: '${stop.visit} من $maxVisits'),
        LineRow(label: 'هاتف الزبون', title: formatPhone(stop.phone)),
        if (stop.phone2 case final phone2?)
          LineRow(
            label: 'رقم ثانٍ',
            title: formatPhone(phone2),
            aside: const Icon(LucideIcons.phone, size: 20),
            onTap: () => launchUrl(Uri(scheme: 'tel', path: phone2)),
          ),
        LineRow(title: 'واتساب', mark: const Icon(LucideIcons.messageCircle), onTap: _whatsApp),
      ]),
    ],
  );
}
