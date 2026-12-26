import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import 'shipment_data.dart';

extension Changing on OwnShipment {
  OwnChange? changeOf(ChangeKind kind) => changes.where((one) => one.kind == kind).firstOrNull;

  /// null إذا لا يُطلب الآن: ليس لهذا الموظف، أو يمنعه حال الشحنة، أو طُلب وينتظر
  OwnChangeOption? optionOf(ChangeKind kind) => changeOf(kind)?.tone == OwnTone.waiting
      ? null
      : options.where((one) => one.kind == kind && one.way != ChangeWay.no).firstOrNull;
}

/// يرسل التغيير، ويقول ما جرى له
mixin AskingChange<W extends ConsumerStatefulWidget> on ConsumerState<W>, Submitting<W> {
  /// نفسه عند إعادة المحاولة، فلا يُسجل تغييران
  String _requestId = const Uuid().v4();

  Future<bool> askChange(
    OwnShipment shipment,
    ChangeKind kind,
    String? value, {
    String? code,
    bool toStaff = false,
  }) async {
    late OwnShipment after;
    final isDone = await submit(() async {
      after = OwnShipment.fromJson(
        await ref.read(apiProvider).post('/merchant-app/shipments/${shipment.number}/changes', {
          'requestId': _requestId,
          'kind': kind.code,
          'value': value,
          'reason': null,
          'code': ?code,
          'toStaff': toStaff,
        }),
      );
    });
    if (!mounted || !isDone) return false;
    _requestId = const Uuid().v4();
    refreshShipments(ref);
    if (after.changeOf(kind) case final change?) showToast(context, change.text);
    return true;
  }
}

/// معلومة في ملف الشحنة، وتغييرها في مكانها بقلم بجانبها، وتحتها أين وصل ما طُلب
class ChangeableRow extends StatefulWidget {
  const ChangeableRow(
    this.shipment,
    this.kind, {
    super.key,
    required this.label,
    required this.title,
    this.detail,
    this.action,
  });

  final OwnShipment shipment;
  final ChangeKind kind;
  final String label;
  final String title;
  final String? detail;

  /// زر آخر بجانب القلم
  final Widget? action;

  @override
  State<ChangeableRow> createState() => _ChangeableRowState();
}

class _ChangeableRowState extends State<ChangeableRow> {
  bool _isEditing = false;

  @override
  Widget build(BuildContext context) {
    final ChangeableRow(:shipment, :kind, :label, :title, :detail, :action) = widget;
    final option = shipment.optionOf(kind);
    final change = shipment.changeOf(kind);
    if (_isEditing && option != null) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 14),
        child: _Editor(shipment, option, onClose: () => setState(() => _isEditing = false)),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LineRow(
          label: label,
          title: title,
          detail: detail,
          aside: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              ?action,
              if (option != null)
                IconButton(
                  tooltip: 'غيّر $label',
                  icon: Icon(LucideIcons.pencil, size: 21, color: context.palette.link),
                  onPressed: () => setState(() => _isEditing = true),
                ),
            ],
          ),
        ),
        if (change != null) ChangeNote(shipment, change),
      ],
    );
  }
}

/// أين وصل ما طُلب، ومعه التراجع ما دام ممكناً
class ChangeNote extends ConsumerStatefulWidget {
  const ChangeNote(this.shipment, this.change, {super.key});
  final OwnShipment shipment;
  final OwnChange change;

  @override
  ConsumerState<ChangeNote> createState() => _ChangeNoteState();
}

class _ChangeNoteState extends ConsumerState<ChangeNote> with Submitting {
  Future<void> _withdraw() async {
    final path = '/merchant-app/shipments/${widget.shipment.number}/changes/${widget.change.id}';
    final isDone = await submit(() => ref.read(apiProvider).post('$path/withdraw'));
    if (!mounted) return;
    refreshShipments(ref);
    if (isDone) showToast(context, 'ألغيت التغيير');
  }

  @override
  Widget build(BuildContext context) {
    final change = widget.change;
    final isWaiting = change.tone == OwnTone.waiting;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 8,
        children: [
          Notice(
            [change.text, if (isWaiting) ?_valuesOf(widget.shipment, change)].join('. '),
            tone: isWaiting ? Tone.warn : Tone.bad,
          ),
          ?failureNotice,
          if (change.mayWithdraw)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: AppButton(
                'ألغِ التغيير',
                kind: ButtonKind.quiet,
                isSmall: true,
                isBusy: isBusy,
                onPressed: _withdraw,
              ),
            ),
        ],
      ),
    );
  }
}

/// الظاهر في السطر قيمة الشحنة الآن. الأخرى تُقال هنا: القديمة لما نُفذ، والمطلوبة لما ينتظر قراراً
String? _valuesOf(OwnShipment shipment, OwnChange change) {
  final now = switch (change.kind) {
    ChangeKind.date => shipment.postponedTo,
    ChangeKind.address => shipment.address,
    ChangeKind.phone => shipment.recipientPhone,
    ChangeKind.phone2 => shipment.recipientPhone2,
    ChangeKind.note => shipment.notes,
    _ => null,
  };
  final isApplied = change.after == now;
  final other = isApplied ? change.before : change.after;
  if (other == null) return null;
  final shown = switch (change.kind) {
    ChangeKind.date => formatDay(other),
    ChangeKind.phone || ChangeKind.phone2 => formatPhone(other),
    _ => other,
  };
  return isApplied ? 'كان: $shown' : 'المطلوب: $shown';
}

class _Editor extends ConsumerStatefulWidget {
  const _Editor(this.shipment, this.option, {required this.onClose});
  final OwnShipment shipment;
  final OwnChangeOption option;
  final VoidCallback onClose;

  @override
  ConsumerState<_Editor> createState() => _EditorState();
}

class _EditorState extends ConsumerState<_Editor> with Submitting, AskingChange {
  late final _value = TextEditingController(
    text: switch (widget.option.kind) {
      ChangeKind.address => widget.shipment.address,
      ChangeKind.note => widget.shipment.notes ?? '',
      _ => '',
    },
  );
  final _code = TextEditingController();
  String? _day;

  /// آخر رقمين من الهاتف الذي وصله الرمز. null قبل إرساله
  String? _tail;

  bool get _needsCode => widget.option.way == ChangeWay.ownerCode;

  @override
  void dispose() {
    _value.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    final path = '/merchant-app/shipments/${widget.shipment.number}/change-code';
    late CodeSent sent;
    final isSent = await submit(
      () async => sent = CodeSent.fromJson(await ref.read(apiProvider).post(path)),
    );
    if (isSent && mounted) setState(() => _tail = sent.tail);
  }

  Future<void> _save({bool toStaff = false}) async {
    final kind = widget.option.kind;
    final isDone = await askChange(
      widget.shipment,
      kind,
      kind == ChangeKind.date ? _day : _value.text.trim(),
      code: _needsCode && !toStaff ? _code.text : null,
      toStaff: toStaff,
    );
    if (isDone) widget.onClose();
  }

  @override
  Widget build(BuildContext context) {
    final OwnChangeOption(:kind, :way, :why) = widget.option;
    final isPhone = kind == ChangeKind.phone || kind == ChangeKind.phone2;
    return ListenableBuilder(
      listenable: Listenable.merge([_value, _code]),
      builder: (context, _) {
        final isWritten = switch (kind) {
          ChangeKind.date => _day != null,
          _ when isPhone => _value.text.length == 11,
          _ => _value.text.trim().isNotEmpty,
        };
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 12,
          children: [
            if (kind == ChangeKind.date)
              DayField(
                'الموعد الجديد',
                day: _day,
                from: widget.shipment.dates.from,
                until: widget.shipment.dates.until,
                error: errorOf('value') ?? errorOf('postponedTo'),
                onChanged: (day) => setState(() => _day = day),
              )
            else
              AppField(
                isPhone ? 'الرقم الجديد' : kind.label,
                controller: _value,
                kind: isPhone ? FieldKind.phone : FieldKind.text,
                autofocus: true,
                error: errorOf('value'),
                hint: kind == ChangeKind.address
                    ? 'داخل ${widget.shipment.areaName ?? 'المنطقة نفسها'}. منطقة أخرى يراجعها موظف'
                    : null,
              ),
            if (why != null) Notice(why, tone: Tone.warn),
            if (_needsCode) ..._codeSteps(isWritten: isWritten),
            ?failureNotice,
            Row(
              spacing: 10,
              children: [
                Expanded(
                  child: AppButton(
                    way == ChangeWay.staff ? 'اطلب التغيير' : 'أكد التغيير',
                    kind: ButtonKind.gold,
                    isBusy: isBusy,
                    onPressed: isWritten && (!_needsCode || _code.text.length == 6) ? _save : null,
                  ),
                ),
                Expanded(
                  child: AppButton('إلغاء', kind: ButtonKind.plain, onPressed: widget.onClose),
                ),
              ],
            ),
          ],
        );
      },
    );
  }

  List<Widget> _codeSteps({required bool isWritten}) => [
    if (_tail case final tail?)
      AppField(
        'الرمز الذي وصل هاتف صاحب الحساب، وآخره $tail',
        controller: _code,
        kind: FieldKind.code,
        error: errorOf('code'),
      )
    else
      AppButton('أرسل الرمز', kind: ButtonKind.plain, isBusy: isBusy, onPressed: _sendCode),
    AppButton(
      'لا يصلني الرمز، حوّله لموظف',
      kind: ButtonKind.quiet,
      onPressed: isWritten && !isBusy ? () => _save(toStaff: true) : null,
    ),
  ];
}

/// زيارة أخرى، أو إيقافها ورجوعها
class MoreVisits extends ConsumerStatefulWidget {
  const MoreVisits(this.shipment, {super.key});
  final OwnShipment shipment;

  @override
  ConsumerState<MoreVisits> createState() => _MoreVisitsState();
}

class _MoreVisitsState extends ConsumerState<MoreVisits> with Submitting, AskingChange {
  Future<void> _visit() async {
    final OwnChangeDates(:from, :until) = widget.shipment.dates;
    final day = await pickDay(context, from: from, until: until);
    if (day != null) await askChange(widget.shipment, ChangeKind.date, day);
  }

  Future<void> _stop(String? why) async {
    final isSure = await showSheet<bool>(
      context,
      title: 'نوقفها ونرجعها إليك؟',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 10,
        children: [
          if (why != null) Text(why, style: Texts.body),
          AppButton(
            'نعم، أوقفها',
            kind: ButtonKind.danger,
            onPressed: () => Navigator.pop(context, true),
          ),
          AppButton('لا', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context)),
        ],
      ),
    );
    if (isSure ?? false) await askChange(widget.shipment, ChangeKind.cancel, null);
  }

  @override
  Widget build(BuildContext context) {
    final visit = widget.shipment.optionOf(ChangeKind.date);
    final stop = widget.shipment.optionOf(ChangeKind.cancel);
    if (visit == null && stop == null) return const SizedBox.shrink();
    return Disclosure(
      stop == null
          ? 'زيارة أخرى'
          : visit == null
          ? 'إيقاف الشحنة'
          : 'زيارة أخرى، أو إيقاف الشحنة',
      children: [
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            ?failureNotice,
            if (visit != null)
              AppButton(
                'اطلب زيارة أخرى',
                kind: ButtonKind.plain,
                isBusy: isBusy,
                onPressed: _visit,
              ),
            if (stop != null)
              AppButton(
                'أوقف الشحنة',
                kind: ButtonKind.danger,
                isBusy: isBusy,
                onPressed: () => _stop(stop.why),
              ),
          ],
        ),
      ],
    );
  }
}
