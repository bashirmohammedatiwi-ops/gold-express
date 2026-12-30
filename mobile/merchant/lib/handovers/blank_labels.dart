import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import '../shipments/copied_phone.dart';

part 'blank_label_history.dart';

const _labelsPath = '/merchant-app/blank-labels';

bool mayIssueLabels(MemberNow now) =>
    now.isMerchantActive &&
    !now.isHeld &&
    (now.job == MemberJob.owner || now.job == MemberJob.storeManager) &&
    now.can(MemberPower.shipmentsCreate);

String? _store(MemberNow now, int? id) {
  if (!mayIssueLabels(now)) return null;
  if (id == null && now.stores.isEmpty && now.allStores) return now.merchantName;
  return now.stores.where((item) => item.id == id).firstOrNull?.name;
}

Future<void> openBlankLabels(BuildContext context, WidgetRef ref, int? storeId) async {
  final now = ref.read(nowProvider);
  final name = _store(now, storeId);
  if (name == null || ref.read(workplaceProvider) != now.memberId) return;
  await showSheet<void>(
    context,
    title: 'إصدار ملصقات فارغة',
    child: _Issue(member: now.memberId, storeId: storeId, name: name),
  );
}

Future<void> openLabelHistory(
  BuildContext context,
  WidgetRef ref,
  int? storeId, {
  LabelPaper paper = LabelPaper.label,
}) async {
  final member = ref.read(nowProvider).memberId;
  final name = _store(ref.read(nowProvider), storeId);
  if (name == null || ref.read(workplaceProvider) != member) return;
  final session = ref.read(_pending);
  bool allowed(MemberNow now, int? workplace) =>
      workplace == member && now.memberId == member && _store(now, storeId) == name;
  void check() {
    if (!context.mounted ||
        !allowed(ref.read(nowProvider), ref.read(workplaceProvider)) ||
        !identical(session, ref.read(_pending))) {
      throw const ApiFailure(409, 'work_changed', 'تغيّر الحساب. افتح الدفعات من جديد.');
    }
  }

  await showSheet<void>(
    context,
    title: 'دفعاتي السابقة',
    child: _LabelHistory(
      storeId: storeId,
      storeName: name,
      paper: paper,
      allowed: allowed,
      check: check,
      session: session,
    ),
  );
}

class _Request {
  _Request(this.count, this.paper);
  final String id = const Uuid().v4();
  final int count;
  LabelPaper paper;
  bool issued = false;
}

/// طلب واحد لكل متجر في الذاكرة. يبقى عند إغلاق اللوحة إذا لم نعرف هل نجح الإصدار.
final _pending = Provider<Map<int?, _Request>>((ref) {
  ref.watch(workplaceProvider);
  return {};
});

/// takeFile يشارك بعد اكتمال التنزيل مباشرة، فنتحقق مرة أخرى قبل تسليمه الملف.
class _CheckedDownload extends Api {
  _CheckedDownload(this.source, this.check) : super(address: source.address);
  final Api source;
  final void Function() check;

  @override
  Future<DownloadedFile> download(String path, Map<String, Object?> query) async {
    final file = await source.download(path, query);
    check();
    return file;
  }
}

Future<void> _shareLabels(
  Api api,
  void Function() check,
  String requestId,
  LabelPaper paper,
) async {
  check();
  try {
    await takeFile(_CheckedDownload(api, check), '$_labelsPath/$requestId', {'paper': paper.code});
  } on ApiFailure {
    rethrow;
  } catch (_) {
    throw const ApiFailure(0, 'share_failed', 'تعذّرت مشاركة الملف. أعد تنزيل نفس الملصقات.');
  }
}

class _Issue extends ConsumerStatefulWidget {
  const _Issue({required this.member, required this.storeId, required this.name});
  final int member;
  final int? storeId;
  final String name;
  @override
  ConsumerState<_Issue> createState() => _IssueState();
}

class _IssueState extends ConsumerState<_Issue> with Submitting {
  late final _requests = ref.read(_pending);
  late _Request? _request = _requests[widget.storeId];
  late LabelPaper _paper = _request?.paper ?? LabelPaper.label;
  late int _count = _request?.count ?? 10;
  bool _review = false;
  bool _invalid = false;

  bool _allowed(MemberNow now, int? workplace) =>
      workplace == widget.member &&
      now.memberId == widget.member &&
      _store(now, widget.storeId) == widget.name;

  void _check() {
    if (!mounted ||
        !_allowed(ref.read(nowProvider), ref.read(workplaceProvider)) ||
        !identical(_requests, ref.read(_pending))) {
      throw const ApiFailure(409, 'work_changed', 'تغيّر الحساب. افتح الإصدار من جديد.');
    }
  }

  Future<void> _issue() async {
    if (isBusy || _invalid || (_request == null && !_review)) return;
    await submit(() async {
      _check();
      final api = ref.read(apiProvider);
      final request = _request ??= _Request(_count, _paper);
      request.paper = _paper;
      _requests[widget.storeId] = request;
      if (!request.issued) {
        final response = await api.post(_labelsPath, {
          'requestId': request.id,
          'storeId': widget.storeId,
          'count': request.count,
        });
        _check();
        final numbers = response['numbers'];
        if (numbers is! List ||
            numbers.length != request.count ||
            !numbers.every((n) => n is String && n.isNotEmpty) ||
            numbers.toSet().length != request.count) {
          throw const ApiFailure(
            409,
            'labels_incomplete',
            'لم نتأكد من الأرقام. أعد المحاولة بنفس الطلب.',
          );
        }
        request.issued = true;
      }
      await _shareLabels(api, _check, request.id, _paper);
    });
  }

  @override
  Widget build(BuildContext context) {
    if (!_allowed(ref.watch(nowProvider), ref.watch(workplaceProvider)) ||
        !identical(_requests, ref.watch(_pending))) {
      return const Notice('تغيّر مكان العمل أو المتجر. أعد فتح الإصدار.', tone: Tone.warn);
    }
    final request = _request;
    final issued = request?.issued == true;
    final review = _review || request != null;
    return PopScope(
      canPop: !isBusy,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          Text('المتجر · ${widget.name}', style: Texts.strong),
          if (!review) ...[
            const Text(
              'كل ملصق يحجز رقم شحنة لهذا المتجر. تُنشأ الشحنة عند ربط الرقم وحفظها.',
              style: Texts.small,
            ),
            TextFormField(
              initialValue: '$_count',
              textDirection: TextDirection.ltr,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: 'عدد الملصقات',
                errorText: _invalid ? 'اختر عدداً من 1 إلى 100' : null,
                border: const OutlineInputBorder(borderRadius: Shape.control),
              ),
              onChanged: (value) => setState(() {
                final digits = localDigits(value);
                _count = RegExp(r'^[0-9]{1,3}$').hasMatch(digits) ? int.parse(digits) : 0;
                _invalid = _count < 1 || _count > 100;
              }),
            ),
          ] else ...[
            Text(
              issued ? 'عدد الملصقات عند الإصدار · $_count' : 'عدد الملصقات · $_count',
              style: Texts.strong,
            ),
            Text(
              issued
                  ? 'تم إصدار الأرقام. عند إعادة التنزيل تحصل على الملصقات غير المستخدمة فقط.'
                  : request != null
                  ? 'لم نتأكد من الإصدار. سنعيد الطلب نفسه دون حجز أرقام أخرى.'
                  : 'تأكد من المتجر والعدد. سيُحجز لكل ملصق رقم جديد.',
              style: Texts.body,
            ),
          ],
          const Text('ورق الطباعة', style: Texts.strong),
          ChoiceChips<LabelPaper>(
            options: const [(LabelPaper.label, '10 × 15 سم'), (LabelPaper.a4, 'A4')],
            chosen: _paper,
            wraps: true,
            onChoose: (paper) {
              if (!isBusy) setState(() => _paper = paper);
            },
          ),
          if (_paper == LabelPaper.a4) const Text('أربعة ملصقات في ورقة A4.', style: Texts.small),
          if (failure case final problem?)
            Notice(
              problem.fields['count'] ?? problem.fields['storeId'] ?? problem.message,
              tone: Tone.bad,
            ),
          if (!review)
            AppButton(
              'مراجعة الإصدار',
              onPressed: _invalid
                  ? null
                  : () {
                      FocusScope.of(context).unfocus();
                      setState(() => _review = true);
                    },
            )
          else ...[
            AppButton(
              issued
                  ? 'إعادة تنزيل الملصقات'
                  : request == null
                  ? 'تأكيد الإصدار والتنزيل'
                  : 'إعادة المحاولة',
              icon: LucideIcons.printer,
              kind: ButtonKind.gold,
              isBusy: isBusy,
              onPressed: isBusy ? null : _issue,
            ),
            if (!isBusy && (request == null || issued))
              AppButton(
                issued ? 'إصدار مجموعة أخرى' : 'تعديل العدد',
                kind: ButtonKind.plain,
                onPressed: () => setState(() {
                  _review = false;
                  _request = null;
                  failure = null;
                }),
              ),
          ],
          AppButton(
            'دفعاتي السابقة',
            icon: LucideIcons.history,
            kind: ButtonKind.plain,
            onPressed: isBusy
                ? null
                : () {
                    FocusScope.of(context).unfocus();
                    openLabelHistory(context, ref, widget.storeId, paper: _paper);
                  },
          ),
          AppButton(
            'إغلاق',
            kind: ButtonKind.quiet,
            onPressed: isBusy ? null : () => Navigator.pop(context),
          ),
        ],
      ),
    );
  }
}
