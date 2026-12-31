import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../api.dart';
import '../contracts.g.dart';
import '../ui/button.dart';
import '../ui/card.dart';
import '../ui/sheet.dart';
import '../ui/theme.dart';

/// رقم على أكثر من شحنة، أو وصل قد يكون لغيرها: من أمامه الطرد يعرف أيها في يده.
/// يرجع رمز المختارة ليُعاد به الطلب نفسه، أو null إذا لم تكن بينها
Future<String?> chooseParcel(BuildContext context, List<ParcelChoice> choices) {
  final say = ProviderScope.containerOf(context).read(sayProvider);
  return showSheet<String>(
    context,
    title: choices.length == 1 ? 'هل هذه هي التي أمامك؟' : 'أيها أمامك؟',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // فرع يعمل بنظامين، وقد يكون ما مسحه ملصقاً قديماً
        if (choices.length == 1)
          Text(say('مسحت رقم وصل، وليس ملصقنا. إذا اختلف الاسم فأغلق هذه: ليست من شحناتنا.')),
        for (final ParcelChoice(:code, :number, :recipientName, :merchantName, :branchName)
            in choices)
          LineRow(
            title: branchName == null ? recipientName ?? number : say('شحنة $branchName'),
            note: [
              if (branchName == null && merchantName != null) 'من $merchantName',
              number,
            ].join('، '),
            onTap: () => Navigator.pop(context, code),
          ),
      ],
    ),
  );
}

/// رقم مكتوب باليد: لا تنتقل شحنة به قبل أن يقول إنها أمامه
Future<bool> confirmParcel(BuildContext context, String whose) async {
  final isHere = await showSheet<bool>(
    context,
    title: 'هل هي أمامك؟',
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 14,
      children: [
        Text(whose, style: Texts.strong),
        AppButton('نعم، أمامي', onPressed: () => Navigator.pop(context, true)),
        AppButton('لا', kind: ButtonKind.quiet, onPressed: () => Navigator.pop(context, false)),
      ],
    ),
  );
  return isHere ?? false;
}
