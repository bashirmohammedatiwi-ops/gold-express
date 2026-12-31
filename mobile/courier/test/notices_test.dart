import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

Json _notice(int id, String title, String what, String about, {bool isRead = false}) => {
  ...{'id': id, 'at': '2026-12-26T07:00:00.000Z', 'title': title, 'text': 'افتحه لتقرأه'},
  'isRead': isRead,
  'opens': {'what': what, 'id': about},
};

void main() {
  const read = 'POST /courier-app/notices/read';

  Future<Phone> openNotices(WidgetTester tester, List<Json> notices) async {
    final phone = await openDay(
      tester,
      day([stop('DX-1', 'زهراء محمد')]),
      answers: {
        'GET /courier-app/notices': (_) => {'items': notices, 'nextCursor': null, 'unread': 2},
        'GET /courier-app/notices/unread': (_) => {'unread': 2},
        read: (_) => {'unread': 0},
      },
    );
    await tester.tap(find.byTooltip('درب اليوم'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('التنبيهات'));
    await tester.pumpAndSettle();
    return phone;
  }

  testWidgets('الضغطة تفتح مكان التنبيه وتجعله مقروءاً', (tester) async {
    final phone = await openNotices(tester, [_notice(9, 'وافق التاجر', 'shipment', 'DX-1')]);
    await press(tester, 'وافق التاجر');
    expect(phone.lastTo(read), {'id': 9, 'andOlder': false});
    expect(find.text('خذ من الزبون'), findsOneWidget);
  });

  testWidgets('شحنة خرجت من قائمته تُقرأ ولا تُفتح، وكلها تُقرأ بضغطة', (tester) async {
    final phone = await openNotices(tester, [
      _notice(9, 'تغيير على شحنة معك', 'shipment', 'DX-7'),
      _notice(8, 'نوع لا يعرفه التطبيق', 'later_kind', '1'),
    ]);
    await press(tester, 'تغيير على شحنة معك');
    expect(find.text('التنبيهات'), findsOneWidget);
    await press(tester, 'قرأتها كلها');
    expect(phone.lastTo(read), {'id': 9, 'andOlder': true});
  });
}
