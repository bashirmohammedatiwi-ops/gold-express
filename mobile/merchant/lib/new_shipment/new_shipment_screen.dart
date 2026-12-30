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
import 'details_step.dart';
import 'known_step.dart';
import 'paste_step.dart';
import 'phone_step.dart';
import 'reading_step.dart';
import 'saved_step.dart';

enum _Step { phone, paste, reading, known, address, amount, details, saved }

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
    if (isBusy || _step != _Step.amount) return;
    final kept = ref.read(keptShipmentsProvider.notifier);
    final shipment = {'requestId': _requestId, ..._form.toJson(creating: true)};
    OwnShipment? saved;
    final isSaved = await submit(() async {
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
    if (!isSaved) return _showFault();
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
      _requestId = requestId;
      _show(at);
    });
    // حقولها ما زالت على الشاشة حتى تُرسم الجديدة
    WidgetsBinding.instance.addPostFrameCallback((_) => done.dispose());
  }

  /// رقم الطلب نفسه، فلا تُنشأ مرتين
  Future<void> _fix(KeptShipment kept) async {
    final areas = await ref.read(areasProvider.future);
    if (!mounted) return;
    _start(ShipmentForm.kept(kept.shipment, areas), kept.requestId, at: _Step.phone);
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
    // تُقرأ قبل الحاجة إليها، فتبقى القائمة إذا انقطع الإنترنت
    ref.watch(areasProvider);
    // يبقى الجواب ما دام الرقم نفسه، فالرجوع خطوة لا يُحسب بحثاً جديداً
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
    _Step.phone => PhoneStep(
      _form,
      stores: widget.now.stores,
      saved: _saved,
      error: errorOf('recipientPhone') ?? errorOf('storeId'),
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
