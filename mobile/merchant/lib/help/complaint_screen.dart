import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../shipments/shipment_data.dart';
import 'help_data.dart';
import 'open_sent.dart';

/// شكوى على شخص. من ملف شحنة يُعرف مندوبها، وغيره تعرفه الإدارة من الشرح
class ComplaintScreen extends ConsumerStatefulWidget {
  const ComplaintScreen({super.key, this.number});
  final String? number;

  @override
  ConsumerState<ComplaintScreen> createState() => _ComplaintScreenState();
}

class _ComplaintScreenState extends ConsumerState<ComplaintScreen> with Submitting, Reporting {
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
      isCourier: isCourier,
      text: _text.text,
    );
    if (mounted && sent != null) openSent(context, sent);
  }

  @override
  Widget build(BuildContext context) {
    final courierName = switch (widget.number) {
      final number? => ref.watch(shipmentProvider(number)).value?.courierName,
      null => null,
    };
    final isCourier = courierName != null && !_isAnother;
    return AppScreen(
      title: OwnProblem.person.label,
      subtitle: 'لا يراها الشخص نفسه',
      startsWithCard: false,
      onBack: () => backToHelp(context),
      footer: [
        AppButton(
          'أرسل الشكوى',
          kind: ButtonKind.gold,
          isBusy: isBusy,
          onPressed: _text.text.trim().isEmpty ? null : () => _send(isCourier: isCourier),
        ),
      ],
      children: [
        if (courierName != null)
          AppCard.rows([
            for (final (isAnother, title) in [(false, 'المندوب $courierName'), (true, 'شخص آخر')])
              LineRow(
                title: title,
                aside: Icon(
                  isAnother == _isAnother ? LucideIcons.circleCheck : LucideIcons.circle,
                  color: context.palette.link,
                ),
                onTap: () => setState(() => _isAnother = isAnother),
              ),
          ]),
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
