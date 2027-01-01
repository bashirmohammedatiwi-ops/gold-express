import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:merchant/notices/notice_bell.dart';
import 'package:merchant/notices/notice_destination.dart';

import 'fake_server.dart';

Json _notice(
  int id,
  String title, {
  String what = 'announcement',
  String target = '1',
  bool read = false,
}) => {
  'id': id,
  'title': title,
  'text': 'تفاصيل التنبيه $id',
  'opens': {'what': what, 'id': target},
  'isRead': read,
  'at': '2026-12-25T09:00:00Z',
};

Future<void> _tap(WidgetTester tester, Finder target) async {
  await tester.ensureVisible(target);
  await tester.pumpAndSettle();
  await tester.tap(target);
  await tester.pumpAndSettle();
}

Future<void> _start(WidgetTester tester, FakeServer server) async {
  tester.view
    ..physicalSize = const Size(360, 780)
    ..devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(server.app);
  await tester.pumpAndSettle();
}

void main() {
  setUp(startEmptyPhone);

  testWidgets('يقرأ الإعلان في مكانه ويحمل الأقدم ثم يقرأ الكل حتى أحدث رقم رآه', (tester) async {
    var unread = 2;
    late final FakeServer server;
    server = FakeServer({
      'GET /me': (_) => me(),
      'GET /notices/unread': (_) => {'unread': unread},
      'GET /notices': (_) => server.queries['GET /notices']?['cursor'] == '13'
          ? {
              ...page([_notice(12, 'إعلان سابق')]),
              'unread': unread,
            }
          : {
              'items': [
                _notice(14, 'تنبيه مقروء', what: 'ticket', read: true),
                _notice(13, 'إعلان جديد'),
              ],
              'nextCursor': 13,
              'unread': unread,
            },
      'POST /notices/read': (body) {
        unread = body['andOlder'] == true ? 0 : 1;
        return {'unread': unread};
      },
    });
    await _start(tester, server);
    expect(find.descendant(of: find.byType(NoticeBell), matching: find.text('2')), findsOneWidget);
    await _tap(tester, find.byTooltip('التنبيهات'));
    await _tap(tester, find.text('الإعلانات'));
    expect(find.text('تنبيه مقروء'), findsNothing);
    await _tap(tester, find.text('إعلان جديد'));
    expect(server.lastTo('POST /notices/read'), {'id': 13, 'andOlder': false});
    expect(find.text('غير مقروء: 1'), findsOneWidget);
    await _tap(tester, find.text('غير مقروء'));
    expect(find.text('إعلان جديد'), findsNothing);
    await _tap(tester, find.text('عرض الأقدم'));
    expect(server.queries['GET /notices'], {'cursor': '13'});
    expect(find.text('إعلان سابق'), findsOneWidget);
    await _tap(tester, find.text('امسح التصفية'));
    await _tap(tester, find.text('قرأتها كلها'));
    expect(server.lastTo('POST /notices/read'), {'id': 14, 'andOlder': true});
    expect(find.text('غير مقروء: 0'), findsOneWidget);
    await _tap(tester, find.text('غير مقروء'));
    expect(find.text('قرأت كل التنبيهات.'), findsOneWidget);
  });

  testWidgets('بحث التنبيهات يجمع الرقم العربي والنوع وحالة القراءة من دون تعديلها', (
    tester,
  ) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /notices': (_) => {
        ...page([
          _notice(16, 'تحديث التذكرة', what: 'ticket', target: '442', read: true),
          _notice(17, 'خبر التاجر'),
        ]),
        'unread': 1,
      },
    });
    await _start(tester, server);
    await _tap(tester, find.byTooltip('التنبيهات'));
    await _tap(tester, find.text('مقروء'));
    await tester.enterText(find.byType(TextField).last, '٤٤٢');
    await tester.pumpAndSettle(const Duration(milliseconds: 400));
    expect(find.text('تحديث التذكرة'), findsOneWidget);
    expect(find.text('خبر التاجر'), findsNothing);
    await _tap(tester, find.text('الإعلانات'));
    expect(find.text('تحديث التذكرة'), findsNothing);
    expect(find.text('قرأتها كلها'), findsNothing);
    await _tap(tester, find.text('امسح التصفية'));
    expect(find.text('خبر التاجر'), findsOneWidget);
  });

  testWidgets('لم تُحفظ القراءة فلا يتغير العدد، وبعد المحاولة الثانية يفتح كشفه', (tester) async {
    var blocked = true;
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /notices': (_) => {
        ...page([_notice(15, 'دفعتك', what: 'payout', target: '118')]),
        'unread': 1,
      },
      'POST /notices/read': (_) =>
          blocked ? const Refusal(503, 'busy', 'حاول لاحقاً') : {'unread': 0},
      'GET /payouts/118': (_) => payout(id: 118),
      'GET /dues': (_) => page([]),
    });
    await _start(tester, server);
    await _tap(tester, find.byTooltip('التنبيهات'));
    await _tap(tester, find.text('دفعتك'));
    expect(find.text('حاول لاحقاً'), findsOneWidget);
    expect(find.text('غير مقروء: 1'), findsOneWidget);
    expect(server.allTo('GET /payouts/118'), isEmpty);
    blocked = false;
    await _tap(tester, find.text('دفعتك'));
    expect(find.text('كشف 118'), findsOneWidget);
  });

  testWidgets('التنبيه القديم في حساب المطّلع لا يفتح له كشف مال', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(job: 'viewer', powers: const []),
      'GET /notices': (_) => {
        ...page([_notice(15, 'إشعار قديم', what: 'payout', target: '118')]),
        'unread': 1,
      },
      'POST /notices/read': (_) => {'unread': 0},
    });
    await _start(tester, server);
    await _tap(tester, find.text('المزيد'));
    await _tap(tester, find.byTooltip('التنبيهات'));
    await _tap(tester, find.text('إشعار قديم'));
    expect(find.text('غير مقروء: 0'), findsOneWidget);
    expect(server.allTo('GET /payouts/118'), isEmpty);
  });

  testWidgets('عند تبديل مكان العمل تظهر تنبيهات العضوية الجديدة وحدها', (tester) async {
    var second = false;
    final member = me();
    final current = member['current'] as Json;
    const other = {'memberId': 2, 'merchantName': 'متجر ثان', 'job': 'owner'};
    final server = FakeServer({
      'GET /me': (_) => {
        ...member,
        'places': [...member['places'] as List<Json>, other],
        'current': second ? {...current, ...other, 'merchantId': 30} : current,
      },
      'GET /notices/unread': (_) => {'unread': second ? 0 : 1},
      'GET /notices': (_) => {
        ...page([_notice(8, second ? 'إعلان المتجر الثاني' : 'إعلان المتجر الأول', read: second)]),
        'unread': second ? 0 : 1,
      },
      'POST /place': (body) {
        second = body['memberId'] == 2;
        return <String, dynamic>{};
      },
    });
    await _start(tester, server);
    await _tap(tester, find.byTooltip('التنبيهات'));
    expect(find.text('إعلان المتجر الأول'), findsOneWidget);
    await _tap(tester, find.byTooltip('رجوع'));
    await _tap(tester, find.text('المزيد'));
    await _tap(tester, find.text('بيانات حسابك'));
    await _tap(tester, find.text('بدّل مكان العمل'));
    await _tap(tester, find.text('متجر ثان'));
    await _tap(tester, find.byTooltip('التنبيهات'));
    expect(find.text('إعلان المتجر الثاني'), findsOneWidget);
    expect(find.text('إعلان المتجر الأول'), findsNothing);
    expect(find.text('غير مقروء: 0'), findsOneWidget);
  });

  test('الوجهة من النوع والصلاحية ولا تؤخذ روابط من نص الإشعار', () {
    final owner = MemberMe.fromJson(me()).current!;
    final viewer = MemberMe.fromJson(me(job: 'viewer', powers: const [])).current!;
    AppNoticeOpens target(AppNoticeOpensWhat what, [String id = '7']) =>
        AppNoticeOpens(what: what, id: id);
    expect(
      destinationFor(owner, target(.shipment, '1000000201-R2'))?.path,
      '/orders/1000000201-R2',
    );
    expect(destinationFor(owner, target(.shipment, '../money')), isNull);
    expect(destinationFor(owner, target(.ticket, '7?edit=1')), isNull);
    expect(destinationFor(owner, target(.compensation))?.path, '/help/compensations/7');
    expect(destinationFor(owner, target(.handover))?.path, '/handovers/7');
    expect(destinationFor(owner, target(.pickups))?.path, '/hand');
    expect(destinationFor(viewer, target(.needs))?.view, OwnView.needs);
    expect(destinationFor(viewer, target(.arrivedToday))?.view, OwnView.delivered);
    for (final what in [
      AppNoticeOpensWhat.ticket,
      AppNoticeOpensWhat.compensation,
      AppNoticeOpensWhat.payout,
      AppNoticeOpensWhat.pickups,
      AppNoticeOpensWhat.handover,
      AppNoticeOpensWhat.reports,
      AppNoticeOpensWhat.unknown,
    ]) {
      expect(destinationFor(viewer, target(what)), isNull);
    }
  });
}
