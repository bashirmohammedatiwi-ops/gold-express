import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:uuid/uuid.dart';

import '../handovers/handover_data.dart';
import '../handovers/tasks.dart';
import '../session/me.dart';
import '../shipments/customer_lookup.dart';
import '../shipments/kept_shipments.dart';
import '../shipments/known_customers.dart';
import '../shipments/order_row.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';
import '../tabs.dart';
import 'address_step.dart';
import 'amount_step.dart';
import 'blank_label_step.dart';
import 'details_step.dart';
import 'known_step.dart';
import 'paste_step.dart';
import 'phone_step.dart';
import 'reading_step.dart';
import 'saved_step.dart';

enum _Step { phone, label, paste, reading, known, address, amount, details, saved }

/// شحنة جديدة. مكان عمل آخر يعني متاجر أخرى، فيبدأ النموذج من جديد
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

class _NewShipmentState extends ConsumerState<_NewShipment> with Submitting {
  /// ما اختاره بيده للشحنات التالية. الشحنة التي على الشاشة متجرها في نموذجها وحده.
  /// فمن يُدخل شحنات متجر واحد لا يختاره كل مرة
  late int? _storeId = switch (widget.now.stores) {
    [final only] => only.id,
    _ => null,
  };
  late ShipmentForm _form = _empty();
  _Step _step = _Step.phone;
  String _message = '';
  CheckedLabel? _label;
  bool _fixing = false;
  // تبقى في الذاكرة فقط عند ضياع رد الخادم. لا تدخل طابور الشحنات العادية.
  Map<String, Object?>? _pending;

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

  // لا ننقل بيانات المتجر السابق إلى الموقع الجديد حتى لو بقي متجر واحد فقط.
  void _restartAfterLoss() {
    if (isBusy || _pending != null || !_lostStore) return;
    _message = '';
    _storeId = widget.now.stores.length == 1 ? widget.now.stores.single.id : null;
    _start(_empty(), const Uuid().v4(), at: _Step.phone);
  }

  void _useLabel(CheckedLabel checked) {
    if (_step != _Step.label || !_matches(checked) || _fixing) return;
    _label = checked;
    _go(_Step.phone);
  }

  Future<void> _changeLabel() async {
    if (isBusy || _pending != null || _fixing) return;
    final label = _label;
    if (label == null) {
      if (_asksStore) {
        final member = widget.now.memberId;
        final form = _form;
        final id = await showSheet<int>(
          context,
          title: 'لأي متجر هذا الملصق؟',
          child: Builder(
            builder: (sheet) => AppCard.rows([
              for (final store in widget.now.stores)
                LineRow(
                  title: store.name,
                  mark: const DiamondIcon(LucideIcons.store),
                  onTap: () => Navigator.pop(sheet, store.id),
                ),
            ]),
          ),
        );
        if (!mounted ||
            id == null ||
            member != widget.now.memberId ||
            _form != form ||
            !_asksStore ||
            _step != _Step.phone ||
            !canUseBlank(widget.now, id)) {
          return;
        }
        _storeId = id;
        _form.storeId = id;
        _form.dropOldCustomer();
      }
      if (canUseBlank(widget.now, _form.storeId)) _go(_Step.label);
      return;
    }
    final remove = await showSheet<bool>(
      context,
      title: 'إزالة الملصق ${label.number}؟',
      child: Builder(
        builder: (sheet) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          spacing: 10,
          children: [
            const Text('يبقى ما كتبته. عند الحفظ سيصدر رقم جديد للشحنة.'),
            AppButton('متابعة بملصق جديد', onPressed: () => Navigator.pop(sheet, true)),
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
    _go(_Step.phone);
  }

  /// رقم الطلب نفسه إذا انقطع الاتصال وأُعيد الحفظ، فلا تُسجل مرتين
  String _requestId = const Uuid().v4();
  final List<OwnShipment> _saved = [];
  late JustSaved _justSaved;

  late final TabbedScreensState? _tabs;

  @override
  void initState() {
    super.initState();
    _tabs = TabbedScreens.of(context);
    ref.read(knownCustomersProvider.notifier).refresh();
  }

  @override
  void dispose() {
    _tabs?.hideBar(isHidden: false);
    _form.dispose();
    super.dispose();
  }

  ShipmentForm _empty() => ShipmentForm(storeId: _storeId, allowOpen: widget.now.allowOpen);

  void _redraw() => setState(() {});
  void _go(_Step step) => setState(() {
    failure = null;
    _show(step);
  });
  void _show(_Step step) {
    _step = step;
    _tabs?.hideBar(isHidden: step != _Step.phone);
  }

  bool get _asksStore => widget.now.stores.length > 1 && _form.storeId == null;

  void _phoneTyped() {
    _form.dropOldCustomer();
    if (_form.isPhoneReady && !_asksStore) return _goOn();
    _redraw();
  }

  void _goOn() => _go(_nextMissing);

  /// أول خطوة فيها نقص، وما ملأته الرسالة لا يُسأل عنه من جديد
  _Step get _nextMissing => switch (_form) {
    _ when !_form.isPhoneReady || _asksStore => _Step.phone,
    _ when _form.customerProblem == null => _Step.amount,
    ShipmentForm(used: null, known: [_, _, ...]) => _Step.known,
    ShipmentForm(used: null, hasCustomer: false) => _Step.known,
    _ => _Step.address,
  };

  void _chooseStore(int id) {
    if (_label != null || _pending != null || isBusy) return;
    _storeId = id;
    _form.storeId = id;
    _phoneTyped();
  }

  void _read(String text, MessageReading message, List<OwnArea> areas) {
    _form.read(message, areas);
    _message = text;
    _go(_Step.reading);
  }

  /// لا ننقل تفاصيل المتجر أو المحافظة إلى موظف تغيّر نطاقه.
  Iterable<OwnShipment> get _recent =>
      _saved.where((item) => item.storeId == _form.storeId && canShowEntry(widget.now, item));

  Future<void> _save() async {
    // قد تصل ضغطة أخرى من زر النموذج السابق قبل أن تُرسم لمحة الحفظ.
    if (isBusy || _step != _Step.amount || _lostStore) return;
    final label = _label;
    if (label == null && _pending != null) return;
    if (label != null && !_matches(label)) return;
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
      if (label != null) {
        try {
          final result = await ref
              .read(apiProvider)
              .post('/merchant-app/blank-labels/shipments', shipment);
          final received = OwnShipment.fromJson(result);
          if (received.number != label.number || received.storeId != label.storeId) {
            throw const ApiFailure(
              0,
              'label_mismatch',
              'تعذّر التحقق من مطابقة الشحنة للملصق والمتجر.',
            );
          }
          saved = received;
        } on FormatException {
          throw ApiFailure.offline;
        } on TypeError {
          throw ApiFailure.offline;
        }
        return;
      }
      final kept = ref.read(keptShipmentsProvider.notifier);
      try {
        saved = OwnShipment.fromJson(
          await ref.read(apiProvider).post('/merchant-app/shipments', shipment),
        );
        await kept.drop(_requestId);
      } on ApiFailure catch (failure) {
        if (failure.status != 0) rethrow;
        await kept.keep(KeptShipment.by(ref.read(nowProvider), shipment));
      }
    });
    if (!mounted) return;
    if (!isSaved) {
      if (label != null) {
        final status = failure?.status ?? 0;
        // إن أعاد الخادم رفضاً صريحاً بعد الانقطاع، يستطيع التاجر تصحيح الحقل أو مراجعة الملصق.
        // يبقى الطلب مقفلاً حين لا نعرف إن كان الحفظ قد نجح.
        final rejected = status == 422 || (status == 409 && failure?.code == 'label_unavailable');
        if (replay && !rejected) return;
        if (status == 0 || status == 408 || status == 429 || status >= 500) return;
        _pending = null;
        if (errorOf('labelNumber') != null || errorOf('number') != null || status == 409) {
          return setState(() => _show(_Step.phone));
        }
      }
      return _showFault();
    }
    if (label != null && !_matches(label)) {
      _pending = null;
      refreshReadyShipments(ref);
      setState(() {});
      showToast(context, 'حُفظت الشحنة في المتجر السابق.');
      return;
    }
    if (saved case final saved?) {
      _saved.insert(0, saved);
      refreshReadyShipments(ref);
    }
    _justSaved = (
      name: _form.name.text,
      place: placeText(_form.area!.governorate, _form.area!.name),
      shipment: saved,
    );
    _start(_empty(), const Uuid().v4(), at: _Step.saved);
  }

  /// نموذج آخر مكان الذي على الشاشة
  void _start(ShipmentForm form, String requestId, {required _Step at}) {
    final done = _form;
    setState(() {
      failure = null;
      _form = form;
      _pending = null;
      _label = null;
      _fixing = false;
      _requestId = requestId;
      _show(at);
    });
    // حقولها ما زالت على الشاشة حتى تُرسم الجديدة
    WidgetsBinding.instance.addPostFrameCallback((_) => done.dispose());
  }

  /// رقم الطلب نفسه، فلا تُنشأ مرتين
  Future<void> _fix(KeptShipment kept) async {
    final areas = await ref.read(areasProvider.future);
    if (!mounted || _label != null || _pending != null || _step != _Step.phone) return;
    _start(ShipmentForm.kept(kept.shipment, areas), kept.requestId, at: _Step.phone);
    _fixing = true;
    _goOn();
  }

  /// خطأ في حقل من خطوة أخرى يفتحها
  void _showFault() {
    const homes = {
      _Step.phone: ['recipientPhone', 'storeId'],
      _Step.address: ['recipientName', 'areaId', 'address', 'recipientPhone2'],
      _Step.details: [
        'description',
        'pieces',
        'notes',
        'reference',
        'allowOpen',
        'fragile',
        'parcelSize',
        'channelId',
      ],
    };
    for (final MapEntry(key: step, value: fields) in homes.entries) {
      if (fields.any((field) => errorOf(field) != null)) return setState(() => _show(step));
    }
  }

  void _finish() {
    _go(_Step.phone);
    context.push(batchPath(_storeId));
  }

  /// null: أول شاشة في عمله، ولا شيء قبلها
  VoidCallback? get _back => switch (_step) {
    _Step.phone => switch (Section.firstFor(widget.now)) {
      Section.add => null,
      final first => () => context.go(first.path),
    },
    _Step.amount => () => _go(_Step.address),
    _Step.details => () => _go(_Step.amount),
    _ => () => _go(_Step.phone),
  };

  @override
  Widget build(BuildContext context) {
    final label = _label;
    if (label != null && _pending != null) {
      final allowed = _matches(label);
      return PopScope(
        canPop: false,
        child: AppScreen(
          title: isBusy ? 'جارٍ حفظ الشحنة' : 'لم نتأكد من الحفظ',
          children: [
            if (allowed) ...[
              Text(
                'ملصق ${label.number} · ${labelStore(widget.now, label.storeId)}',
                style: Texts.strong,
              ),
              if (!isBusy) ...[
                if (failure case final problem?) Notice(problem.message, tone: Tone.bad),
                const Text(
                  'لا تنشئ شحنة ثانية. أعد إرسال البيانات نفسها بعد عودة الاتصال. لم تُضف الشحنة إلى قائمة الإرسال بلا إنترنت.',
                ),
              ],
              AppButton('أعد إرسال الشحنة نفسها', isBusy: isBusy, onPressed: isBusy ? null : _save),
              if (!isBusy && widget.now.can(MemberPower.shipmentsRead))
                AppButton(
                  'راجع شحناتك',
                  kind: ButtonKind.plain,
                  onPressed: () => context.push('/orders/search'),
                ),
            ] else
              const Notice(
                'لم تعد صلاحية هذا المتجر متاحة. راجع مسؤول الحساب قبل المتابعة.',
                tone: Tone.warn,
              ),
          ],
        ),
      );
    }
    if (_lostStore) {
      return AppScreen(
        title: 'تغيّر موقع التجهيز',
        children: [
          const Notice(
            'تغيّر المتجر أو صلاحية الإنشاء. أوقفنا الإدخال حتى لا تنتقل بيانات الشحنة إلى متجر آخر.',
            tone: Tone.warn,
          ),
          if (widget.now.isMerchantActive && widget.now.can(MemberPower.shipmentsCreate))
            AppButton('اترك المسودة وابدأ من جديد', onPressed: isBusy ? null : _restartAfterLoss)
          else
            AppButton('العودة إلى حسابي', onPressed: () => context.go(Section.account.path)),
        ],
      );
    }
    // لا نبحث عن هاتف من مسودة موقع لم يعد متاحاً.
    ref.watch(areasProvider);
    if (_form.isPhoneReady) ref.watch(customerLookupProvider(_form.phone.text));
    final back = _back;
    return PopScope(
      canPop: back == null,
      onPopInvokedWithResult: (didPop, _) => didPop ? null : back!(),
      // محتوى كل خطوة يبدأ من أوله
      child: KeyedSubtree(key: ValueKey(_shown), child: _screen(_shown)),
    );
  }

  /// لا نعرف عن الرقم شيئاً، فيُكتب عنوانه مباشرة
  _Step get _shown => _step == _Step.known && !isCustomerAsked(ref, _form) ? _Step.address : _step;

  Widget _screen(_Step step) => switch (step) {
    _Step.label => BlankLabelStep(storeId: _form.storeId, onChecked: _useLabel, onBack: _back!),
    _Step.phone => PhoneStep(
      _form,
      stores: widget.now.stores,
      saved: _saved,
      label: _label,
      onLabel: _fixing ? null : _changeLabel,
      error:
          errorOf('labelNumber') ??
          errorOf('number') ??
          errorOf('recipientPhone') ??
          errorOf('storeId') ??
          (_label != null ? failure?.message : null),
      onStore: _chooseStore,
      onTyped: _phoneTyped,
      onNext: _goOn,
      onPaste: () => _go(_Step.paste),
      onFix: _fix,
      onDone: _finish,
      onBack: _back,
    ),
    _Step.paste => PasteStep(onRead: _read, onBack: _back!),
    _Step.reading => ReadingStep(
      _form,
      message: _message,
      onNext: _goOn,
      onEdit: () => _go(_Step.address),
      onBack: _back!,
    ),
    _Step.known => KnownStep(
      _form,
      key: ValueKey(_form.phone.text),
      onFilled: _goOn,
      onWrite: () => _go(_Step.address),
      onBack: _back!,
    ),
    _Step.address => AddressStep(
      _form,
      recent: _recent,
      errorOf: errorOf,
      failure: failureNotice,
      onChanged: _redraw,
      onKnown: () => _go(_Step.known),
      onNext: () => _go(_Step.amount),
      onBack: _back!,
    ),
    _Step.amount => AmountStep(
      _form,
      labelSummary: _label == null
          ? null
          : 'ملصق ${_label!.number} · ${labelStore(widget.now, _form.storeId)}',
      errorOf: errorOf,
      failure: failureNotice,
      isBusy: isBusy,
      onChanged: _redraw,
      onCustomer: () => _go(_Step.address),
      onDetails: () => _go(_Step.details),
      onSave: _save,
      onBack: _back!,
    ),
    _Step.details => DetailsStep(
      _form,
      previous: _recent.firstOrNull,
      errorOf: errorOf,
      onChanged: _redraw,
      onBack: _back!,
    ),
    _Step.saved => SavedStep(
      _justSaved,
      count: _saved.length,
      onNext: () => _go(_Step.phone),
      onDone: _saved.isNotEmpty && widget.now.can(MemberPower.shipmentsHandover) ? _finish : null,
    ),
  };
}
