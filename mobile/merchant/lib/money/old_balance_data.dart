import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../session/me.dart';
import 'money_data.dart';

/// رصيده في النظام القديم يوم انتقل فرعه، وما ننتظر جوابه عنه. لصاحب الحساب وحده
final oldBalanceProvider = FutureProvider.autoDispose<OwnOpeningPage>((ref) async {
  ref
    ..watch(workplaceProvider)
    ..refreshWhileShown();
  return OwnOpeningPage.fromJson(await ref.read(apiProvider).get('/merchant-app/opening'));
});

const DueFilter oldLines = (payoutId: null, place: null, kind: DueKind.opening);

/// ننتظر منه موافقة على كشفه، أو على تصحيح فيه
bool needsAnswer(OwnOpeningPage page) =>
    page.requests.isNotEmpty || (page.statement != null && page.statement!.answer == null);

extension BalanceNow on OwnOpening {
  /// بعد ما صُحح يوم النقل وبعده، كجمع الأسطر التي يراها
  int get now => balance + correctedBy;
}

/// جوابه يحرر مالاً أو يوقفه
void refreshOldBalance(WidgetRef ref) {
  ref.invalidate(oldBalanceProvider);
  refreshMoney(ref);
}

/// ما كتبه عن سطر ولم يرسله بعد
class Objection {
  const Objection({required this.said, required this.note, this.dueId, this.oldNumber});

  /// null لشحنة لم يجدها في كشفه
  final int? dueId;
  final String? oldNumber;
  final int said;
  final String note;

  Json get body => {'dueId': dueId, 'oldNumber': oldNumber, 'said': said, 'note': note};
}
