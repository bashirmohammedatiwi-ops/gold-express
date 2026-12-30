import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'fake_server.dart';

void main() {
  setUp(startEmptyPhone);

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.ensureVisible(find.text(text).last);
    await tester.tap(find.text(text).last);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, FakeServer server) async {
    tester.view
      ..physicalSize = const Size(400, 1600)
      ..devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(server.app);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('المساعدة'));
    await tester.pumpAndSettle();
    await tap(tester, 'شيء آخر');
  }

  Future<void> say(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField), text);
    await tester.pump();
  }

  Future<void> send(WidgetTester tester) async {
    await tester.tap(find.byTooltip('أرسل'));
    await tester.pumpAndSettle();
  }

  Json change({String way = 'direct', String state = 'proposed'}) => {
    ...{'id': 'c1', 'number': '1000000052', 'recipientName': 'أم حسين', 'areaName': 'الكوفة'},
    ...{'kind': 'phone', 'before': '07701234567', 'after': '07809998877', 'way': way},
    ...{'why': null, 'state': state, 'outcome': state == 'sent' ? 'ينتظر التأكيد' : null},
    'isPending': state == 'sent',
  };
  Json said(int id, String text, {bool isMine = false, List<Json> changes = const []}) => {
    ...{'id': id, 'at': '2026-12-25T09:00:00Z', 'isMine': isMine, 'text': text},
    ...{'facts': <Json>[], 'changes': changes},
  };
  Json chat(List<Json> messages, {bool isReady = true}) => {
    'isReady': isReady,
    'messages': messages,
  };
  Json sent() => {'ticket': ticket(), 'isNew': true};

  testWidgets('المساعد يجهز التغيير، ولا يُرسل قبل أن يؤكده صاحبه', (tester) async {
    var state = 'none';
    Json now() => chat([
      if (state != 'none') ...[
        said(1, 'بدل رقم أم حسين', isMine: true),
        said(2, 'راجع التغيير ثم أكده.', changes: [change(state: state)]),
      ],
    ]);
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /assistant': (_) => now(),
      'POST /assistant/messages': (_) {
        state = 'proposed';
        return now();
      },
      'POST /assistant/changes/c1/confirm': (_) {
        state = 'sent';
        return {'ok': true};
      },
    });
    await open(tester, server);
    await say(tester, 'بدل رقم أم حسين');
    await send(tester);
    expect(server.lastTo('POST /assistant/messages')['text'], 'بدل رقم أم حسين');
    expect(find.text(formatPhone('07809998877')), findsOneWidget);
    expect(find.text(formatPhone('07701234567')), findsOneWidget);
    expect(server.allTo('POST /assistant/changes/c1/confirm'), isEmpty);
    await tap(tester, 'أكد');
    expect(server.lastTo('POST /assistant/changes/c1/confirm'), {'toStaff': false});
    expect(find.text('أرسلنا التغيير، ينتظر التأكيد'), findsOneWidget);
    expect(find.text('أكد'), findsNothing);
  });

  testWidgets('ما يحتاج رمزاً يُؤكد برمز صاحب الحساب، أو يُحوّل لموظف', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /assistant': (_) => chat([
        said(2, 'راجع التغيير ثم أكده.', changes: [change(way: 'owner_code')]),
      ]),
      'POST /shipments/1000000052/change-code': (_) => {'from': 'message', 'tail': '30'},
      'POST /assistant/changes/c1/confirm': (_) => {'ok': true},
    });
    await open(tester, server);
    await tap(tester, 'أكد برمز');
    expect(find.textContaining('هاتف صاحب الحساب'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '123456');
    await tester.pumpAndSettle();
    expect(server.lastTo('POST /assistant/changes/c1/confirm'), {
      'code': '123456',
      'toStaff': false,
    });
    await tap(tester, 'بلا رمز، حوّله لموظف');
    expect(server.lastTo('POST /assistant/changes/c1/confirm'), {'toStaff': true});
  });

  testWidgets('إذا لم يرد المساعد يصل النص نفسه موظفاً', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /assistant': (_) => chat([]),
      'POST /assistant/messages': (_) =>
          const Refusal(503, 'assistant_unavailable', 'المساعد لا يرد الآن'),
      'POST /tickets': (_) => sent(),
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await say(tester, 'أريد تغيير وقت الاستلام');
    await send(tester);
    expect(find.text('المساعد لا يرد الآن'), findsOneWidget);
    await tap(tester, 'أريد موظفاً');
    expect(server.lastTo('POST /tickets'), containsPair('text', 'أريد تغيير وقت الاستلام'));
    expect(server.lastTo('POST /tickets'), containsPair('problem', 'other'));
  });

  testWidgets('والقسم مطفأ يكتب لموظف من الشاشة نفسها', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'POST /tickets': (_) => sent(),
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    expect(find.text('اكتب طلبك'), findsOneWidget);
    expect(find.text('أريد موظفاً'), findsNothing);
    await say(tester, 'أحتاج أكياساً للتغليف');
    await send(tester);
    expect(server.lastTo('POST /tickets'), containsPair('text', 'أحتاج أكياساً للتغليف'));
  });

  testWidgets('محادثة فارغة: طلب جاهز يملأ الخانة، ومن يريد موظفاً يكتب له', (tester) async {
    final server = FakeServer({
      'GET /me': (_) => me(),
      'GET /assistant': (_) => chat([]),
      'POST /tickets': (_) => sent(),
      'GET /tickets/31': (_) => ticket(),
    });
    await open(tester, server);
    await tap(tester, 'أجّل شحنة …');
    expect(tester.widget<TextField>(find.byType(TextField)).controller?.text, 'أجّل شحنة ');
    await say(tester, '');
    await tap(tester, 'أريد موظفاً');
    expect(server.allTo('POST /tickets'), isEmpty);
    expect(find.text('أجّل شحنة …'), findsNothing);
    await say(tester, 'أحتاج أكياساً');
    await send(tester);
    expect(server.lastTo('POST /tickets'), containsPair('text', 'أحتاج أكياساً'));
    expect(server.allTo('POST /assistant/messages'), isEmpty);
  });
}
