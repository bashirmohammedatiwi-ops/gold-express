import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

Json _manifest(int id, {int left = 0}) => {
  ...{'id': id, 'branchId': 1, 'branchName': 'فرع النجف', 'courierId': courierId},
  ...{'courierName': 'حسين كاظم', 'day': '2026-12-25', 'openedAt': '2026-12-25T05:00:00.000Z'},
  ...{'leftAt': '2026-12-25T06:00:00.000Z', 'count': 3, 'delivered': 2 - left, 'returned': 1},
  ...{'gone': 0, 'left': left},
};

Json _item(String number, String name, {String? ending}) => {
  ...{'number': number, 'recipientName': name, 'areaName': 'حي السعد', 'codAmount': 50000},
  ...{'ending': ending, 'endedAt': null},
};

void main() {
  Future<Phone> openManifests(WidgetTester tester, Map<String, Answer> answers) async {
    final phone = await openDay(tester, day(const []), answers: answers);
    await tester.tap(find.text('نقدي'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('حسابي'));
    await tester.pumpAndSettle();
    await press(tester, 'كشوف التوزيع');
    return phone;
  }

  testWidgets('كشوفه صفحة بعد صفحة، والكشف يبدأ بما زال معه', (tester) async {
    await openManifests(tester, {
      'GET /courier-app/manifests': (query) => query['cursor'] == null
          ? {
              'items': [_manifest(41, left: 1)],
              'nextCursor': 41,
            }
          : {
              'items': [_manifest(12)],
              'nextCursor': null,
            },
      'GET /courier-app/manifests/41': (_) => {
        ..._manifest(41, left: 1),
        'items': [
          _item('DX-1', 'زهراء محمد', ending: 'delivered'),
          _item('DX-2', 'مروة كريم', ending: 'returned'),
          _item('DX-3', 'سارة علي'),
        ],
      },
    });
    expect(find.text('معك 1، سُلّمت 1، رجعت 1'), findsOneWidget);
    await press(tester, 'عرض الأقدم');
    expect(find.textContaining('كشف 12'), findsOneWidget);
    await tester.tap(find.textContaining('كشف 41'));
    await tester.pumpAndSettle();
    expect(find.text('ما زالت معك (1)'), findsOneWidget);
    expect(
      tester.getTopLeft(find.text('سارة علي')).dy,
      lessThan(tester.getTopLeft(find.text('زهراء محمد')).dy),
    );
    expect(find.text('رجعت إلى المخزن'), findsOneWidget);
    expect(find.byTooltip('تنزيل'), findsOneWidget);
  });

  testWidgets('بلا كشوف، ورقم لا يعرفه', (tester) async {
    final phone = await openManifests(tester, {
      'GET /courier-app/manifests': (_) => {'items': <Json>[], 'nextCursor': null},
    });
    expect(find.textContaining('لم تخرج بقائمة بعد'), findsOneWidget);
    await tester.enterText(find.byType(TextField), '999');
    await tester.pump(const Duration(seconds: 1));
    await tester.pumpAndSettle();
    expect(phone.lastTo('GET /courier-app/manifests')['q'], '999');
    expect(find.text('لا كشف لك بهذا الرقم.'), findsOneWidget);
  });
}
