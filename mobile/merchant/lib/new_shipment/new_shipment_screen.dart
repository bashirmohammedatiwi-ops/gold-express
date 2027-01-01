import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:uuid/uuid.dart';

import '../handovers/handover_data.dart';
import '../session/me.dart';
import '../shipments/form_fields.dart';
import '../shipments/form_spots.dart';
import '../shipments/kept_shipments.dart';
import '../shipments/known_customers.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';
import '../store/no_internet_yet.dart';
import '../tabs.dart';
import 'amount_card.dart';
import 'blank_label_step.dart';
import 'customer_card.dart';
import 'details_card.dart';
import 'goods_card.dart';
import 'kept_card.dart';
import 'paste_step.dart';
import 'saved_step.dart';
import 'unsure_save.dart';
import 'ways.dart';

enum _Step { write, paste, label, saved }

/// قد تتغيّر المتاجر المسموحة وهو يضيف
bool canShowEntry(MemberNow member, OwnShipment order) =>
    member.can(MemberPower.shipmentsRead) &&
    (member.governorates.isEmpty || member.governorates.contains(order.governorate)) &&
    (member.allStores ||
        (order.storeId == null
            ? member.stores.isEmpty
            : member.stores.any((store) => store.id == order.storeId)));

/// طلب جديد في شاشة واحدة. مكان عمل آخر يعني متاجر أخرى، فيبدأ النموذج من جديد
class NewShipmentScreen extends ConsumerWidget {
  const NewShipmentScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    return _NewShipment(key: ValueKey(now.memberId), now);
  }
}

class _NewShipment extends ConsumerStatefulWidget {
  const _NewShipment(this.now, {super.key});
  final MemberNow now;

  @override
  ConsumerState<_NewShipment> createState() => _NewShipmentState();
}

class _NewShipmentState extends ConsumerState<_NewShipment> with Submitting, FormSpots {
  /// ما اختاره بيده للطلبات التالية، فمن يُدخل طلبات متجر واحد لا يختاره كل مرة
  late int? _storeId = switch (widget.now.stores) {
    [final only] => only.id,
    _ => null,
  };
  late ShipmentForm _form = _empty();
  _Step _step = _Step.write;

  /// الرسالة التي امتلأت منها الخانات، ليقارنها وهو يراجع
  String? _message;
  CheckedLabel? _label;

  /// المرفوض الذي يصححه الآن مكان طلب جديد
  KeptShipment? _fixing;

  /// ضغط الحفظ وفيه نقص، فتظهر الأخطاء تحت خاناتها
  bool _tried = false;

  // تبقى في الذاكرة فقط عند ضياع رد الخادم. لا تدخل طابور الطلبات العادية.
  Map<String, Object?>? _pending;

  /// رقم الإرسال نفسه إذا انقطع الاتصال وأُعيد الحفظ، فلا يُحفظ الطلب مرتين
  String _requestId = const Uuid().v4();
  final List<OwnShipment> _saved = [];
  late JustSaved _justSaved;

  @override
  void initState() {
    super.initState();
    ref.read(knownCustomersProvider.notifier).refresh();
  }

  @override
  void dispose() {
    _form.dispose();
    super.dispose();
  }

  ShipmentForm _empty() => ShipmentForm(storeId: _storeId, allowOpen: widget.now.allowOpen);

  void _redraw() => setState(() {});
  void _go(_Step step) => setState(() {
    failure = null;
    _step = step;
  });

  bool get _asksStore => widget.now.stores.length > 1 && _form.storeId == null;

  bool _matches(CheckedLabel label) =>
      label.memberId == widget.now.memberId &&
      label.storeId == _form.storeId &&
      canUseBlank(widget.now, label.storeId);

  bool get _lostStore {
    final label = _label;
    if (label != null) return !_matches(label);
    if (_step == _Step.label) return !canUseBlank(widget.now, _form.storeId);
    return _form.storeId != null && !widget.now.stores.any((store) => store.id == _form.storeId);
  }

  Map<String, String> get _problems => {
    if (_asksStore) 'storeId': 'اختر المتجر',
    ..._form.problems,
  };

  String? _errorOf(String field) => errorOf(field) ?? (_tried ? _problems[field] : null);

  // لا ننقل بيانات المتجر السابق إلى الموقع الجديد حتى لو بقي متجر واحد فقط.
  void _restartAfterLoss() {
    if (isBusy || _pending != null || !_lostStore) return;
    _storeId = widget.now.stores.length == 1 ? widget.now.stores.single.id : null;
    _start(_empty(), const Uuid().v4());
  }

  void _chooseStore(int id) {
    if (_label != null || _pending != null || isBusy) return;
    _storeId = id;
    _form.storeId = id;
    _redraw();
  }

  void _chooseWay(Way way) {
    switch (way) {
      case Way.write:
        _go(_Step.write);
      case Way.paste:
        _go(_Step.paste);
      case Way.file:
        context.push('/uploads');
    }
  }

  void _read(String text, MessageReading message, List<OwnArea> areas) {
    _form.read(message, areas);
    _message = text.trim();
    // ما لم تذكره الرسالة يظهر ناقصاً من الآن، فلا يظن أنه قُرئ
    _tried = true;
    _go(_Step.write);
  }

  void _useLabel(CheckedLabel checked) {
    if (_step != _Step.label || !_matches(checked) || _fixing != null) return;
    _label = checked;
    _go(_Step.write);
  }

  void _openLabel() {
    if (isBusy || _pending != null || _fixing != null) return;
    if (canUseBlank(widget.now, _form.storeId)) return _go(_Step.label);
    // كل ملصق مطبوع لمتجر بعينه
    showToast(context, 'اختر المتجر أولاً');
    showSpot('storeId');
  }

  Future<void> _removeLabel(CheckedLabel label) async {
    if (isBusy || _pending != null || _fixing != null) return;
    final remove = await showSheet<bool>(
      context,
      title: 'إزالة الملصق ${label.number}؟',
      child: Builder(
        builder: (sheet) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            const Text('يبقى ما كتبته. وعند الحفظ يأخذ الطلب رقماً جديداً.'),
            AppButton('أكمل بملصق جديد', onPressed: () => Navigator.pop(sheet, true)),
            AppButton(
              'احتفظ بالملصق',
              kind: ButtonKind.plain,
              onPressed: () => Navigator.pop(sheet, false),
            ),
          ],
        ),
      ),
    );
    if (!mounted ||
        remove != true ||
        _label != label ||
        _pending != null ||
        isBusy ||
        !_matches(label)) {
      return;
    }
    _label = null;
    _requestId = const Uuid().v4();
    _go(_Step.write);
  }

  /// لا ننقل تفاصيل المتجر أو المحافظة إلى موظف تغيّر نطاقه.
  List<OwnShipment> get _entered => [
    for (final one in _saved)
      if (canShowEntry(widget.now, one)) one,
  ];
  Iterable<OwnShipment> get _recent => _entered.where((one) => one.storeId == _form.storeId);

  Future<void> _save() async {
    // قد تصل ضغطة أخرى من زر النموذج السابق قبل أن تُرسم شاشة الحفظ.
    if (isBusy || _step != _Step.write || _lostStore) return;
    final label = _label;
    if (label == null && _pending != null) return;
    if (label != null && !_matches(label)) return;
    if (_pending == null && _problems.isNotEmpty) {
      setState(() {
        _tried = true;
        failure = null;
      });
      return showSpot(_problems.keys.first);
    }
    final replay = _pending != null;
    final shipment =
        _pending ??
        {
          'requestId': _requestId,
          ..._form.toJson(creating: true),
          if (label != null) 'labelNumber': label.number,
        };
    if (label != null) _pending = shipment;
    OwnShipment? saved;
    final isSaved = await submit(() async {
      saved = label == null ? await _send(shipment) : await _sendLabelled(shipment, label);
    });
    if (!mounted) return;
    if (!isSaved) return _showFailure(label, isReplay: replay);
    if (label != null && !_matches(label)) {
      _pending = null;
      refreshReadyShipments(ref);
      setState(() {});
      showToast(context, 'حُفظ الطلب في المتجر السابق.');
      return;
    }
    if (saved case final saved?) {
      _saved.insert(0, saved);
      refreshReadyShipments(ref);
    }
    _justSaved = (name: _form.name.text.trim(), storeId: _form.storeId, shipment: saved);
    _start(_empty(), const Uuid().v4(), at: _Step.saved);
  }

  /// null: لم يصل، فبقي في الهاتف ويُرسل وحده. انقطع الإنترنت، أو انتهت جلسته وهو يكتب فيُرسل
  /// حين يدخل. وقد تُغلق هذه الشاشة قبل الرد، فنعرف كاتبه ورقم إرساله من قبل الإرسال
  Future<OwnShipment?> _send(Map<String, Object?> shipment) async {
    final kept = ref.read(keptShipmentsProvider.notifier);
    final api = ref.read(apiProvider);
    final written = KeptShipment.by(widget.now, shipment);
    if (!await kept.mayPost(written.memberId)) {
      await kept.keep(written);
      return null;
    }
    try {
      final saved = OwnShipment.fromJson(await api.post('/merchant-app/shipments', shipment));
      await kept.drop(written.requestId);
      return saved;
    } on ApiFailure catch (failure) {
      if (failure.status != 0 && failure.status != 401) rethrow;
      await kept.keep(written);
      return null;
    }
  }

  /// رقمه على ورقة في يده، فلا نقبل رداً عن رقم آخر، ولا رداً لم نفهمه
  Future<OwnShipment> _sendLabelled(Map<String, Object?> shipment, CheckedLabel label) async {
    try {
      final received = OwnShipment.fromJson(
        await ref.read(apiProvider).post('/merchant-app/blank-labels/shipments', shipment),
      );
      if (received.number != label.number || received.storeId != label.storeId) {
        throw const ApiFailure(0, 'label_mismatch', 'تعذّر التحقق من مطابقة الطلب للملصق والمتجر.');
      }
      return received;
    } on FormatException {
      throw ApiFailure.offline;
    } on TypeError {
      throw ApiFailure.offline;
    }
  }

  void _showFailure(CheckedLabel? label, {required bool isReplay}) {
    if (label != null) {
      final status = failure?.status ?? 0;
      // إن أعاد الخادم رفضاً صريحاً بعد الانقطاع، يستطيع التاجر تصحيح الحقل أو مراجعة الملصق.
      // يبقى الطلب مقفلاً حين لا نعرف إن كان الحفظ قد نجح.
      final rejected = status == 422 || (status == 409 && failure?.code == 'label_unavailable');
      if (isReplay && !rejected) return;
      if (status == 0 || status == 408 || status == 429 || status >= 500) return;
      setState(() => _pending = null);
    }
    if (failure?.fields.keys.firstOrNull case final field?) showSpot(field);
  }

  /// نموذج آخر مكان الذي على الشاشة
  void _start(ShipmentForm form, String requestId, {_Step at = _Step.write}) {
    final done = _form;
    setState(() {
      failure = null;
      _form = form;
      _pending = null;
      _label = null;
      _message = null;
      _fixing = null;
      _tried = false;
      _requestId = requestId;
      _step = at;
    });
    // حقولها ما زالت على الشاشة حتى تُرسم الجديدة
    WidgetsBinding.instance.addPostFrameCallback((_) => done.dispose());
  }

  /// رقم الإرسال نفسه، فلا يُنشأ مرتين. وما بدأ بكتابته لا يُمسح بلا سؤال
  Future<void> _fix(KeptShipment kept) async {
    bool mayFix() => mounted && _label == null && _pending == null && _step == _Step.write;
    if (_form.isStarted && _fixing == null) {
      final leaves = await showSheet<bool>(
        context,
        title: 'تترك ما تكتبه الآن؟',
        child: _LeaveWriting(kept.recipientName),
      );
      if (leaves != true || !mayFix()) return;
    }
    late final List<OwnArea> areas;
    final isRead = await submit(() async => areas = await ref.read(areasProvider.future));
    if (!isRead || !mayFix()) return;
    _start(ShipmentForm.kept(kept.shipment, areas), kept.requestId);
    setState(() {
      _fixing = kept;
      _tried = true;
    });
  }

  /// null: أول شاشة في عمله، ولا شيء قبلها
  VoidCallback? get _back => switch (_step) {
    _Step.write || _Step.saved => switch (Section.firstFor(widget.now)) {
      Section.add => _step == _Step.saved ? () => _go(_Step.write) : null,
      final first => () => _leave(first.path),
    },
    _ => () => _go(_Step.write),
  };

  void _leave(String path) {
    if (_step == _Step.saved) _go(_Step.write);
    context.go(path);
  }

  @override
  Widget build(BuildContext context) {
    final label = _label;
    if (label != null && _pending != null) {
      return UnsureSave(
        label,
        isAllowed: _matches(label),
        isBusy: isBusy,
        failure: failure,
        onRetry: _save,
      );
    }
    if (_lostStore) {
      return LostStore(
        mayRestart: widget.now.isMerchantActive && widget.now.can(MemberPower.shipmentsCreate),
        onRestart: isBusy ? null : _restartAfterLoss,
      );
    }
    ref.watch(areasProvider);
    _form.fee = watchFee(ref, storeId: _form.storeId, area: _form.area);
    final back = _back;
    return PopScope(
      canPop: back == null,
      onPopInvokedWithResult: (didPop, _) => didPop ? null : back!(),
      child: switch (_step) {
        _Step.write => _writing(back),
        _Step.paste => PasteStep(
          ways: Ways(Way.paste, onChoose: _chooseWay),
          onRead: _read,
          onBack: back!,
        ),
        _Step.label => BlankLabelStep(storeId: _form.storeId, onChecked: _useLabel, onBack: back!),
        _Step.saved => SavedStep(
          _justSaved,
          key: ValueKey(_requestId),
          entered: _entered,
          onNext: () => _go(_Step.write),
          onLater: _leave,
        ),
      },
    );
  }

  Widget _writing(VoidCallback? back) {
    final now = widget.now;
    final label = _label;
    final missing = _tried ? _problems.length : 0;
    return AppScreen(
      key: ValueKey(_requestId),
      title: 'طلب جديد',
      subtitle: now.stores.length == 1 ? now.stores.single.name : null,
      onBack: back,
      below: Ways(Way.write, onChoose: _chooseWay),
      footer: [
        ?_otherFailure,
        if (missing > 0) Missing(missingText(missing)),
        AppButton(
          'احفظ الطلب',
          icon: LucideIcons.check,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: _save,
        ),
      ],
      children: [
        NoInternetYet(
          text: (since) =>
              'لا إنترنت الآن. المناطق والبضاعة كما كانت $since. يُحفظ طلبك هنا ويُرسل وحده.',
        ),
        if (label != null)
          spot(
            'labelNumber',
            Notice(
              'ملصق جاهز ${label.number}، ${labelStore(now, label.storeId)}',
              action: HeaderAction(LucideIcons.x, 'إزالة الملصق', () => _removeLabel(label)),
            ),
          )
        else if (_fixing case final fixing?)
          Notice(
            'تصحّح طلب ${fixing.recipientName}. لم يُقبل: ${fixing.problem}',
            tone: Tone.warn,
            action: HeaderAction(
              LucideIcons.x,
              'اتركه الآن',
              () => isBusy ? null : _start(_empty(), const Uuid().v4()),
            ),
          )
        else
          KeptCard(onFix: _fix),
        if (_message case final message?) _FromMessage(message, missing: missing),
        if (now.stores.length > 1 && label == null)
          spot(
            'storeId',
            AppCard(
              children: [
                const Text('من أي متجر؟', style: Texts.title),
                ChoiceChips(
                  wraps: true,
                  options: [for (final store in now.stores) (store.id, store.name)],
                  chosen: _form.storeId,
                  onChoose: _chooseStore,
                ),
                if (_errorOf('storeId') case final error?) Fault(error),
              ],
            ),
          ),
        CustomerCard(_form, errorOf: _errorOf, spot: spot, recent: _recent, onChanged: _redraw),
        GoodsCard(_form, errorOf: _errorOf, spot: spot, onChanged: _redraw),
        AmountCard(_form, errorOf: _errorOf, spot: spot, onChanged: _redraw),
        DetailsCard(
          _form,
          errorOf: _errorOf,
          spot: spot,
          onChanged: _redraw,
          isNew: true,
          previous: _recent.firstOrNull,
          onLabel: _fixing != null || label != null ? null : _openLabel,
        ),
      ],
    );
  }

  /// خطأ عام، أو في شيء ليس له خانة هنا، كرقم الملصق
  Widget? get _otherFailure => switch (failure?.fields.entries.firstOrNull) {
    null => failureNotice,
    final fault when hasSpot(fault.key) && fault.key != 'labelNumber' => null,
    final fault => Notice(fault.value, tone: Tone.bad),
  };
}

/// في النموذج طلب لم يُحفظ، وهو يفتح غيره مكانه
class _LeaveWriting extends StatelessWidget {
  const _LeaveWriting(this.name);
  final String name;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      const Text('لم تحفظ الطلب الذي تكتبه، ويُمسح إذا فتحت غيره.'),
      AppButton('أكمل ما أكتبه', onPressed: () => Navigator.pop(context, false)),
      AppButton(
        'امسحه وصحّح طلب $name',
        kind: ButtonKind.plain,
        onPressed: () => Navigator.pop(context, true),
      ),
    ],
  );
}

/// ما امتلأ من الرسالة يُراجع، والرسالة نفسها تحته ليقارن
class _FromMessage extends StatelessWidget {
  const _FromMessage(this.message, {required this.missing});
  final String message;
  final int missing;

  @override
  Widget build(BuildContext context) => AppCard(
    spacing: 4,
    children: [
      Text(
        missing == 0
            ? 'امتلأ الطلب من الرسالة. راجعه قبل الحفظ.'
            : 'امتلأ الطلب من الرسالة. راجعه، وأكمل ما لم نجده فيها.',
        style: Texts.strong.copyWith(color: context.palette.good),
      ),
      Disclosure('نص الرسالة', children: [SelectableText(message, style: Texts.body)]),
    ],
  );
}
