import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../session/me.dart';
import '../shipments/shipment_data.dart';
import 'help_data.dart';
import 'open_sent.dart';

/// شكوى على شخص. من ملف شحنة يُعرف مندوبها، وغيره تعرفه الإدارة من الشرح
class ComplaintScreen extends ConsumerWidget {
  const ComplaintScreen({super.key, this.number});
  final String? number;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = ref.watch(nowProvider);
    if (!now.mayReport(OwnProblem.person) ||
        now.isActivating ||
        (number != null && !now.can(MemberPower.shipmentsRead))) {
      return AppScreen(
        title: OwnProblem.person.label,
        onBack: () => backToHelp(context),
        children: const [Notice('لا يمكنك تقديم هذه الشكوى من حسابك الحالي.')],
      );
    }
    final result = number == null ? null : ref.watch(shipmentProvider(number!));
    final shipment = result?.value;
    final error = result?.error;
    if (number != null &&
        (shipment == null ||
            !shipment.mayReport ||
            error is ApiFailure && const [401, 403, 404].contains(error.status))) {
      return AppScreen(
        title: OwnProblem.person.label,
        onBack: () => backToHelp(context),
        children: [
          if (result?.isLoading == true)
            const Center(child: CircularProgressIndicator())
          else
            const Notice('ارجع إلى الشحنة للتحقق من حالتها.'),
        ],
      );
    }
    return _Complaint(
      number: number,
      shipment: shipment,
      key: ValueKey((now.memberId, number, shipment?.courierName, shipment?.statusChangedAt)),
    );
  }
}

class _Complaint extends ConsumerStatefulWidget {
  const _Complaint({super.key, required this.number, required this.shipment});
  final String? number;
  final OwnShipment? shipment;
  @override
  ConsumerState<_Complaint> createState() => _ComplaintScreenState();
}

class _ComplaintScreenState extends ConsumerState<_Complaint> with Submitting, Reporting {
  final _text = TextEditingController();
  bool _isAnother = false;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send({required bool isCourier}) async {
    final sent = await report(
      OwnProblem.person,
      number: widget.number,
      verify: widget.shipment,
      isCourier: isCourier,
      text: _text.text,
    );
    if (mounted && sent != null) openSent(context, sent);
  }

  @override
  Widget build(BuildContext context) {
    final courierName = widget.shipment?.courierName;
    final isCourier = courierName != null && !_isAnother;
    return AppScreen(
      title: OwnProblem.person.label,
      subtitle: 'لا يراها الشخص نفسه',
      onBack: () => backToHelp(context),
      footer: [
        AppButton(
          'أرسل الشكوى',
          isBusy: isBusy,
          onPressed: _text.text.trim().isEmpty ? null : () => _send(isCourier: isCourier),
        ),
      ],
      children: [
        if (courierName != null)
          for (final (isAnother, title) in [(false, 'المندوب $courierName'), (true, 'شخص آخر')])
            ChoiceRow(
              title,
              isChosen: isAnother == _isAnother,
              onTap: () => setState(() => _isAnother = isAnother),
            ),
        AppField(
          'ماذا حدث؟',
          controller: _text,
          lines: 5,
          hint: isCourier ? null : 'اكتب من هو، وأين، ومتى',
          error: errorOf('text'),
          onChanged: (_) => setState(() {}),
        ),
        const Notice('يراها صاحب الحساب ومن كتبها وحدهما من فريقك.'),
        ?failureNotice,
      ],
    );
  }
}
