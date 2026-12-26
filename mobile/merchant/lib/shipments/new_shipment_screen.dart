import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../session/me.dart';
import 'customer_card.dart';
import 'customer_score.dart';
import 'form_fields.dart';
import 'kept_card.dart';
import 'kept_shipments.dart';
import 'message_box.dart';
import 'order_row.dart';
import 'shipment_data.dart';
import 'shipment_form.dart';

enum _Step { phone, customer, amount }

/// شحنة جديدة. مكان عمل آخر يعني متاجر أخرى، فيبدأ النموذج من جديد
class NewShipmentScreen extends ConsumerWidget {
  const NewShipmentScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    return _NewShipment(key: ValueKey(now.memberId), stores: now.stores, allowOpen: now.allowOpen);
  }
}

class _NewShipment extends ConsumerStatefulWidget {
  const _NewShipment({super.key, required this.stores, required this.allowOpen});
  final List<MemberStore> stores;
  final bool allowOpen;

  @override
  ConsumerState<_NewShipment> createState() => _NewShipmentState();
}

class _NewShipmentState extends ConsumerState<_NewShipment> with Submitting {
  /// المتجر يبقى لما بعدها، فمن يُدخل شحنات متجر واحد لا يختاره كل مرة
  late int? _storeId = widget.stores.length == 1 ? widget.stores.single.id : null;
  late ShipmentForm _form = _empty();
  _Step _step = _Step.phone;

  /// رقم الطلب نفسه إذا انقطع الاتصال وأُعيد الحفظ، فلا تُسجل مرتين
  String _requestId = const Uuid().v4();
  final List<OwnShipment> _saved = [];

  @override
  void dispose() {
    _form.dispose();
    super.dispose();
  }

  ShipmentForm _empty() => ShipmentForm(storeId: _storeId, allowOpen: widget.allowOpen);

  void _redraw() => setState(() {});
  void _go(_Step step) => setState(() {
    failure = null;
    _step = step;
  });

  bool get _asksStore => widget.stores.length > 1 && _storeId == null;

  void _phoneTyped() {
    _form.dropOldCustomer();
    if (_form.isPhoneReady && !_asksStore) return _go(_nextMissing);
    _redraw();
  }

  /// أول خطوة فيها نقص، وما ملأته الرسالة لا يُسأل عنه من جديد
  _Step get _nextMissing => switch (_form) {
    _ when !_form.isPhoneReady || _asksStore => _Step.phone,
    _ when _form.customerProblem != null => _Step.customer,
    _ => _Step.amount,
  };

  void _chooseStore(int id) {
    _storeId = id;
    _form.storeId = id;
    _phoneTyped();
  }

  void _read(MessageReading message, List<OwnArea> areas) {
    _form.read(message, areas);
    _go(_nextMissing);
    if (!_form.isPhoneReady) showToast(context, 'لم نجد رقم هاتف في الرسالة. اكتبه بيدك');
  }

  Future<void> _save() async {
    final kept = ref.read(keptShipmentsProvider.notifier);
    final shipment = {'requestId': _requestId, ..._form.toJson()};
    var isKept = false;
    final isSaved = await submit(() async {
      try {
        final saved = await ref.read(apiProvider).post('/merchant-app/shipments', shipment);
        _saved.insert(0, OwnShipment.fromJson(saved));
        await kept.drop(_requestId);
      } on ApiFailure catch (failure) {
        if (failure.status != 0) rethrow;
        isKept = true;
        await kept.keep(
          KeptShipment(
            memberId: ref.read(nowProvider).memberId,
            writtenAt: DateTime.now().toUtc().toIso8601String(),
            shipment: shipment,
          ),
        );
      }
    });
    if (!mounted) return;
    if (!isSaved) return _showFault();
    if (!isKept) refreshShipments(ref);
    showToast(
      context,
      isKept ? 'لا إنترنت. حُفظت في هاتفك وتُرسل وحدها' : 'حُفظت ${_saved.first.recipientName}',
    );
    _start(_empty(), const Uuid().v4());
  }

  /// نموذج آخر مكان الذي على الشاشة
  void _start(ShipmentForm form, String requestId) {
    final done = _form;
    setState(() {
      failure = null;
      _form = form;
      _requestId = requestId;
      _step = form.isPhoneReady ? _nextMissing : _Step.phone;
    });
    // حقولها ما زالت على الشاشة حتى تُرسم الجديدة
    WidgetsBinding.instance.addPostFrameCallback((_) => done.dispose());
  }

  /// رقم الطلب نفسه، فلا تُنشأ مرتين
  Future<void> _fix(KeptShipment kept) async {
    final areas = await ref.read(areasProvider.future);
    if (mounted) _start(ShipmentForm.kept(kept.shipment, areas), kept.requestId);
  }

  /// خطأ في حقل من خطوة سابقة يعيد إليها
  void _showFault() {
    if (errorOf('recipientPhone') != null) return setState(() => _step = _Step.phone);
    if (['recipientName', 'areaId', 'address', 'recipientPhone2'].any((f) => errorOf(f) != null)) {
      setState(() => _step = _Step.customer);
    }
  }

  @override
  Widget build(BuildContext context) {
    // تُقرأ قبل الحاجة إليها، فتبقى القائمة إذا انقطع الإنترنت
    ref.watch(areasProvider);
    // يبقى الجواب ما دام الرقم نفسه، فالرجوع خطوة لا يُحسب بحثاً جديداً
    if (_form.isPhoneReady) ref.watch(customerLookupProvider(_form.phone.text));
    return _screen();
  }

  Widget _screen() => PopScope(
    canPop: _step == _Step.phone,
    onPopInvokedWithResult: (didPop, _) => didPop ? null : _back(),
    child: AppScreen(
      title: 'شحنة جديدة',
      subtitle: _saved.isEmpty ? null : 'أدخلت الآن: ${_saved.length}',
      startsWithCard: _step != _Step.phone,
      onBack: _step == _Step.phone ? null : _back,
      below: StepsLine(const ['الهاتف', 'الزبون', 'المبلغ'], at: _step.index),
      footer: _footer(),
      children: [
        ...switch (_step) {
          _Step.phone => _phone(),
          _Step.customer => [
            CustomerCard(_form, key: ValueKey(_form.phone.text), onFilled: _redraw),
            CustomerFields(_form, errorOf: errorOf, onChanged: _redraw),
            CustomerScoreCard(_form),
          ],
          _Step.amount => _amount(),
        },
        ?failureNotice,
      ],
    ),
  );

  void _back() => _go(_Step.values[_step.index - 1]);

  List<Widget> _phone() => [
    if (widget.stores.length > 1) ...[
      const Text('من أي متجر؟', style: Texts.strong),
      AppCard.rows([
        for (final store in widget.stores)
          LineRow(
            title: store.name,
            aside: Icon(
              store.id == _storeId ? LucideIcons.circleCheck : LucideIcons.circle,
              color: context.palette.link,
            ),
            onTap: () => _chooseStore(store.id),
          ),
      ]),
    ],
    AppField(
      'هاتف الزبون',
      controller: _form.phone,
      kind: FieldKind.phone,
      error: errorOf('recipientPhone') ?? _form.phoneProblem,
      onChanged: (_) => _phoneTyped(),
    ),
    MessageBox(onRead: _read),
    KeptCard(onFix: _fix),
    if (_saved.isNotEmpty)
      AppCard.rows([
        for (final shipment in _saved.take(3))
          LineRow(
            title: shipment.recipientName ?? shipment.number,
            note: placeText(shipment.governorate, shipment.areaName),
            aside: Text(
              shipment.codAmount == 0 ? 'مدفوعة' : formatNumber(shipment.codAmount),
              style: Texts.strong,
            ),
            onTap: () => context.push('/orders/${shipment.number}'),
          ),
      ]),
  ];

  List<Widget> _amount() => [
    AppCard.rows([
      LineRow(
        title: _form.name.text,
        detail: placeText(_form.area!.governorate, _form.area!.name),
        note: '${_form.address.text}\n${formatPhone(_form.phone.text)}',
        aside: const Icon(LucideIcons.pencil, size: 21),
        onTap: () => _go(_Step.customer),
      ),
      if (ref.watch(customerLookupProvider(_form.phone.text)).value?.score case final score?
          when score.orders > 0)
        CustomerScoreLine(score),
    ]),
    AmountFields(_form, errorOf: errorOf, onChanged: _redraw),
  ];

  List<Widget> _footer() => switch (_step) {
    _Step.phone => [
      if (_form.isPhoneReady && _asksStore) const Missing('اختر المتجر'),
      if (_form.isPhoneReady && !_asksStore)
        AppButton('التالي: الزبون', onPressed: () => _go(_Step.customer)),
    ],
    _Step.customer => [
      if (_form.customerProblem case final problem?) Missing(problem),
      AppButton(
        'التالي: المبلغ',
        onPressed: _form.customerProblem == null ? () => _go(_Step.amount) : null,
      ),
    ],
    _Step.amount => [
      if (_form.amountProblem case final problem?) Missing(problem),
      AppButton(
        switch (_form.codAmount) {
          final amount? when amount > 0 => 'احفظ بـ${formatNumber(amount)}، والتالية',
          0 => 'احفظ مدفوعة، والتالية',
          _ => 'احفظ، والتالية',
        },
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _form.amountProblem == null ? _save : null,
      ),
    ],
  };
}
