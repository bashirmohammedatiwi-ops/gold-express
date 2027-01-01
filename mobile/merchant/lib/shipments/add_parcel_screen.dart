import 'dart:math';

import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../handovers/handover_data.dart';
import '../help/sent_photos.dart';
import '../help/taking_photos.dart';
import '../printing/print_screen.dart';
import '../session/me.dart';
import 'form_fields.dart';
import 'order_money.dart';
import 'order_screen.dart';
import 'shipment_data.dart';
import 'shipment_form.dart';

/// كما في السيرفر: MOST_PARCELS في packages/shared
const _most = 10;

/// بعد أن نأخذ منه شيئاً يكون المندوب عدّ وذهب، فالطرد الجديد طلب وحده
bool takesMoreParcels(OwnShipment order) =>
    order.siblings.every(
      (one) =>
          one.status == OwnShipmentSiblingStatus.newValue ||
          one.status == OwnShipmentSiblingStatus.cancelled,
    ) &&
    [order.parcel?.no ?? 1, for (final one in order.siblings) one.no].reduce(max) < _most;

/// ما يطلبه الفرع عن البضاعة قبل أن يملأ شيئاً
final _askedProvider = FutureProvider.autoDispose.family<GoodsAsked, int?>((ref, storeId) async {
  ref.watch(workplaceProvider);
  return GoodsAsked.fromJson(
    await ref.read(apiProvider).get('/merchant-app/goods-asked', {'storeId': ?storeId}),
  );
});

/// نسي طرداً: يزيده على طلب ما زال عنده، للزبون نفسه وبلا أجرة ثانية
class AddParcelScreen extends ConsumerWidget {
  const AddParcelScreen(this.number, {super.key});
  final String number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final found = ref.watch(shipmentProvider(number));
    // بعد الحفظ تتجدد بيانات الطلب، فلا يُعاد بناء الشاشة من أولها
    if (found.value case final order?) return _Adding(order, key: ValueKey(number));
    return AppScreen(
      title: 'أضف طرداً',
      onBack: () => backToOrders(context),
      children: [
        Loaded(
          found,
          onRetry: () => ref.invalidate(shipmentProvider(number)),
          builder: (_) => const SizedBox.shrink(),
        ),
      ],
    );
  }
}

class _Adding extends ConsumerStatefulWidget {
  const _Adding(this.order, {super.key});
  final OwnShipment order;

  @override
  ConsumerState<_Adding> createState() => _AddingState();
}

class _AddingState extends ConsumerState<_Adding> with Submitting, TakingPhotos {
  // ثابت ما دامت الشاشة مفتوحة، فإعادة الإرسال عند انقطاع الإنترنت لا تضيف طردين
  final _requestId = const Uuid().v4();
  late final int _no = (widget.order.parcel?.of ?? 1) + 1;
  final _amount = TextEditingController();
  final _value = TextEditingController();
  final _pieces = TextEditingController(text: '1');
  final _goods = TextEditingController();
  bool _tried = false;
  OwnShipment? _saved;

  @override
  void dispose() {
    for (final field in [_amount, _value, _pieces, _goods]) {
      field.dispose();
    }
    super.dispose();
  }

  int? _typed(TextEditingController field) => int.tryParse(digitsOf(field.text));

  int? get _likely => likelyOf(_typed(_amount));
  String? get _missing => switch (_typed(_amount)) {
    null => 'اكتب المبلغ، أو صفراً',
    _ when _likely != null => 'اكتب المبلغ كاملاً',
    _ => null,
  };

  Future<void> _save() async {
    if (_missing != null) return setState(() => _tried = true);
    final goods = _goods.text.trim();
    final isDone = await submit(() async {
      _saved = OwnShipment.fromJson(
        await ref.read(apiProvider).post('/merchant-app/shipments/${widget.order.number}/parcels', {
          'requestId': _requestId,
          'codAmount': _typed(_amount),
          'declaredValue': _typed(_value),
          'pieces': _typed(_pieces) ?? 1,
          'description': goods.isEmpty ? null : goods,
          'photoIds': [...sentPhotos.keys],
        }),
      );
    });
    if (isDone && mounted) refreshReadyShipments(ref);
  }

  void _redraw(String _) => setState(() {});

  @override
  Widget build(BuildContext context) {
    if (_saved case final saved?) return _Added(saved, _no);
    final asked = ref.watch(_askedProvider(widget.order.storeId)).value;
    final name = widget.order.recipientName;
    return AppScreen(
      title: 'الطرد $_no من الطلب نفسه',
      subtitle: [?name, 'بلا أجرة توصيل ثانية'].join('، '),
      onBack: () => backToOrders(context),
      footer: [
        AppButton(
          'أضف الطرد $_no',
          icon: LucideIcons.check,
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: _save,
        ),
      ],
      children: [
        ...photoNotices,
        AppCard(
          spacing: 14,
          children: [
            AppField(
              'كم يدفع الزبون عنه؟',
              controller: _amount,
              kind: FieldKind.amount,
              isMain: true,
              hint: 'اكتب صفراً إذا كان المبلغ كله على الطرد الأول',
              error: errorOf('codAmount') ?? (_tried ? _missing : null),
              onChanged: _redraw,
            ),
            if (_likely case final amount?)
              LikelyAmount(amount, field: _amount, onChanged: () => _redraw('')),
            AppField('البضاعة', controller: _goods, error: errorOf('description')),
            AppField(
              'عدد القطع',
              controller: _pieces,
              kind: FieldKind.count,
              error: errorOf('pieces'),
            ),
            if (asked?.value != GoodsAsk.off || errorOf('declaredValue') != null)
              AppField(
                'قيمة البضاعة',
                controller: _value,
                kind: FieldKind.amount,
                error: errorOf('declaredValue'),
                hint: 'نعوضك بها إذا ضاع أو تلف',
              ),
            if (asked != null && asked.photo != GoodsAsk.off || errorOf('photoIds') != null) ...[
              const Text('صورة البضاعة', style: Texts.strong),
              if (errorOf('photoIds') case final error?) Notice(error, tone: Tone.bad),
              if (sentPhotos.isNotEmpty) SentPhotos(sentPhotos, side: 84, onRemove: removePhoto),
              hasUnsentPhoto
                  ? AppButton('أعد إرسال الصورة', isBusy: isBusy, onPressed: resendPhoto)
                  : AppButton(
                      sentPhotos.isEmpty ? 'صوّر البضاعة' : 'أضف صورة',
                      icon: LucideIcons.camera,
                      kind: ButtonKind.plain,
                      isBusy: isBusy,
                      onPressed: takePhoto,
                    ),
            ],
          ],
        ),
      ],
    );
  }
}

/// تغيّر العدد المكتوب على كل ملصق، فتُطبع كلها من جديد
class _Added extends StatelessWidget {
  const _Added(this.order, this.no);
  final OwnShipment order;
  final int no;

  @override
  Widget build(BuildContext context) => AppScreen(
    isBlue: true,
    title: 'أُضيف الطرد $no',
    onBack: () => backToOrders(context),
    footer: [
      AppButton(
        'اطبع الملصقات كلها',
        icon: LucideIcons.printer,
        kind: ButtonKind.gold,
        onPressed: () async {
          final isPrinted = await openPrint(context, labelsOf(order));
          if (isPrinted && context.mounted) backToOrders(context);
        },
      ),
      AppButton('لاحقاً', kind: ButtonKind.plain, onPressed: () => backToOrders(context)),
    ],
    children: [
      Milestone(
        'صار الطلب $no طرود',
        stamp: const Stamp(),
        text: 'العدد مكتوب على كل ملصق. اطبعها كلها، وضعها مكان القديمة.',
      ),
    ],
  );
}
