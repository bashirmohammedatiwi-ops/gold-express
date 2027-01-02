import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/order_screen.dart';
import '../shipments/shipment_data.dart';
import '../shipments/shipment_form.dart';
import 'amount_change_screen.dart';
import 'asking_change.dart';

/// تغيير واحد في شحنة عندنا: قيمته الجديدة، ومن يؤكدها
class ChangeScreen extends ConsumerWidget {
  const ChangeScreen(this.number, this.kind, {super.key});
  final String number;
  final ChangeKind kind;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final provider = shipmentProvider(number);
    final found = ref.watch(provider);
    if (found.value case final shipment?) {
      if (kind == ChangeKind.amount && shipment.amount.mayAsk) return AmountChange(shipment);
      if (shipment.optionOf(kind) case final option?) return _Change(shipment, option);
    }
    return AppScreen(
      title: kind.label,
      onBack: () => backToOrders(context),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(provider),
          builder: (_) => const Notice('لا يتغير هذا في الطلب الآن.'),
        ),
      ],
    );
  }
}

class _Change extends ConsumerStatefulWidget {
  const _Change(this.shipment, this.option);
  final OwnShipment shipment;
  final OwnChangeOption option;

  @override
  ConsumerState<_Change> createState() => _ChangeState();
}

class _ChangeState extends ConsumerState<_Change> with Submitting, AskingChange {
  late final _value = TextEditingController(
    text: switch (widget.option.kind) {
      ChangeKind.address => widget.shipment.address,
      ChangeKind.note => widget.shipment.notes ?? '',
      _ => '',
    },
  );
  final _code = TextEditingController();
  String? _day;

  /// من أين الرمز، وآخر رقمين من الهاتف الذي وصله. null قبل طلبه
  OwnerCodeSent? _sent;

  bool get _needsCode => widget.option.way == ChangeWay.ownerCode;
  bool get _isByPassword => ref.watch(codeSourceProvider).value == CodeSource.password;
  bool get _isProofWritten =>
      _sent?.from == CodeSource.password ? _code.text.isNotEmpty : _code.text.length == 6;
  bool get _isPhone => const {ChangeKind.phone, ChangeKind.phone2}.contains(widget.option.kind);
  bool get _isWritten => switch (widget.option.kind) {
    ChangeKind.date => _day != null,
    _ when _isPhone => isMobile(_value.text),
    _ => _value.text.trim().isNotEmpty,
  };

  @override
  void dispose() {
    _value.dispose();
    _code.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    final path = '/merchant-app/shipments/${widget.shipment.number}/change-code';
    late OwnerCodeSent sent;
    final isSent = await submit(
      () async => sent = OwnerCodeSent.fromJson(await ref.read(apiProvider).post(path)),
    );
    if (isSent && mounted) setState(() => _sent = sent);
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
    if (isDone && mounted) context.pop(true);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: Listenable.merge([_value, _code]),
    builder: (context, _) => AppScreen(
      title: switch (widget.option.kind) {
        ChangeKind.date => 'الموعد الجديد',
        ChangeKind.address => 'العنوان الجديد',
        ChangeKind.note => 'ملاحظة للمندوب',
        _ => 'الرقم الجديد',
      },
      subtitle:
          '${widget.shipment.recipientName ?? widget.shipment.number}، ${inOrderWords(widget.shipment.title)}',
      onBack: () => backToOrders(context),
      footer: _buttons(),
      footerWhileTyping: _buttons().take(1).toList(),
      children: [
        _field(),
        if (widget.option.why case final why?) Notice(inOrderWords(why), tone: Tone.warn),
        if (_sent case OwnerCodeSent(:final from, :final tail))
          AppField(
            switch (from) {
              CodeSource.password => 'أكد بكلمة سرك',
              CodeSource.app => 'الرمز من تطبيق المصادقة',
              _ => 'الرمز الذي وصل هاتف صاحب الحساب، وآخره $tail',
            },
            controller: _code,
            kind: from == CodeSource.password ? FieldKind.password : FieldKind.code,
            error: errorOf('code'),
          ),
        ?failureNotice,
      ],
    ),
  );

  List<Widget> _buttons() => [
    if (_needsCode && _sent == null)
      AppButton(
        _isByPassword ? 'أؤكده بكلمة السر' : 'أؤكده برمز',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _isWritten ? _sendCode : null,
      )
    else
      AppButton(
        widget.option.way == ChangeWay.staff ? 'اطلب التغيير' : 'أكد التغيير',
        kind: ButtonKind.gold,
        isBusy: isBusy,
        onPressed: _isWritten && (!_needsCode || _isProofWritten) ? _save : null,
      ),
    if (_needsCode)
      AppButton(
        _isByPassword ? 'حوّله لموظف' : 'بلا رمز، حوّله لموظف',
        kind: ButtonKind.plain,
        onPressed: _isWritten && !isBusy ? () => _save(toStaff: true) : null,
      ),
  ];

  Widget _field() {
    final OwnChangeDates(:from, :until) = widget.shipment.dates;
    return switch (widget.option.kind) {
      ChangeKind.date when until != null && _daysIn(from, until).length <= _mostRows => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 9,
        children: [
          for (final day in _daysIn(from, until))
            ChoiceRow(
              '${formatDay(day)}، ${formatWeekday(day)}',
              isChosen: day == _day,
              onTap: () => setState(() => _day = day),
            ),
          if (errorOf('value') ?? errorOf('postponedTo') case final error?)
            Notice(error, tone: Tone.bad),
        ],
      ),
      ChangeKind.date => DayField(
        'الموعد الجديد',
        day: _day,
        from: from,
        until: until,
        error: errorOf('value') ?? errorOf('postponedTo'),
        onChanged: (day) => setState(() => _day = day),
      ),
      final kind => AppField(
        switch (kind) {
          _ when _isPhone => 'هاتف الزبون',
          ChangeKind.address => 'أقرب نقطة دالة',
          _ => 'ماذا يعرف المندوب؟',
        },
        controller: _value,
        kind: _isPhone ? FieldKind.phone : FieldKind.text,
        autofocus: true,
        error: errorOf('value'),
        hint: kind == ChangeKind.address
            ? 'داخل ${widget.shipment.areaName ?? 'المنطقة نفسها'}. منطقة أخرى يراجعها موظف'
            : null,
      ),
    };
  }
}

/// أيام أكثر منها أسهل في التقويم
const _mostRows = 7;

List<String> _daysIn(String from, String until) => [
  for (var day = from; day.compareTo(until) <= 0; day = addDays(day, 1)) day,
];
