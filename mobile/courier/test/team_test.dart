import 'package:dahab_kit/dahab_kit.dart';
import 'package:dahab_kit/testing.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fake_server.dart';

const _helper = '3f1f0c55-9d0e-4c5b-8a60-3f0c3a0a0002';

Json _team({String state = 'working', int cash = 0}) => {
  'main': null,
  'members': [
    {
      ...{'courierId': _helper, 'courierName': 'علي جاسم', 'phone': '07705550199'},
      ...{'state': state, 'held': 3, 'delivered': 2, 'cash': cash},
    },
  ],
};

void main() {
  final three = [
    stop('DX-1', 'زهراء محمد'),
    stop('DX-2', 'مروة كريم', area: 'حي الأمير'),
    stop('DX-3', 'سارة علي', area: 'حي الأمير'),
  ];
  const give = 'POST /courier-app/team/give';

  Future<void> openAccount(WidgetTester tester) async {
    await tester.tap(find.text('نقدي'));
    await tester.pumpAndSettle();
  }

  Future<Phone> openTeam(
    WidgetTester tester, {
    Map<String, Answer> answers = const {},
    int cash = 0,
  }) async {
    final phone = await openDay(
      tester,
      day(three, over: {'cash': 90000}),
      answers: {
        'GET /courier-app/team': (_) => _team(cash: cash),
        ...answers,
      },
    );
    await openAccount(tester);
    return phone;
  }

  testWidgets('من يعمل وحده لا يرى قسم المندوبين', (tester) async {
    await openDay(tester, day(three));
    await openAccount(tester);
    expect(find.text('مندوبون يعملون معي'), findsNothing);
  });

  testWidgets('ما في جيب من تحته مفصول عن نقده، وكله عليه', (tester) async {
    await openTeam(tester, cash: 40000);
    expect(find.text('90,000'), findsOneWidget);
    expect(find.text('النقد معك 50,000', findRichText: true), findsOneWidget);
    expect(find.text('مع من يعمل معك 40,000', findRichText: true), findsOneWidget);
    await press(tester, 'مندوبون يعملون معي');
    expect(find.text('يعمل الآن'), findsOneWidget);
    expect(find.text('3 شحنات'), findsOneWidget);
    expect(find.text('40,000'), findsOneWidget);
  });

  testWidgets('يعطي حياً كاملاً وما مسحه بيده، في طلب واحد', (tester) async {
    late final Phone phone;
    phone = await openTeam(
      tester,
      answers: {
        give: (body) {
          phone.day = day(const []);
          return {'moved': (body['numbers'] as List).length};
        },
      },
    );
    await press(tester, 'مندوبون يعملون معي');
    await press(tester, 'أعطه');
    await press(tester, 'حي الأمير');
    await press(tester, 'امسح ما في يدك');
    phone.label = 'DX-1';
    await press(tester, 'الكاميرا');
    expect(find.text('أُضيفت: زهراء محمد'), findsOneWidget);
    expect(phone.countTo(give), 0);
    await press(tester, 'أعطه 3 شحنات');
    expect(phone.countTo(give), 1);
    expect(phone.lastTo(give), {
      'courierId': _helper,
      'numbers': ['DX-1', 'DX-2', 'DX-3'],
    });
    expect(find.text('أعطه'), findsNothing);
  });

  testWidgets('انقطع الإنترنت: ما اختاره يبقى، والإعادة ترسل الأرقام نفسها', (tester) async {
    final phone = await openTeam(
      tester,
      answers: {
        give: (_) => {'moved': 2},
      },
    );
    await press(tester, 'مندوبون يعملون معي');
    await press(tester, 'أعطه');
    await press(tester, 'حي الأمير');
    phone.isOffline = true;
    await press(tester, 'أعطه شحنتين');
    expect(find.text(ApiFailure.offline.message), findsOneWidget);
    phone.isOffline = false;
    await press(tester, 'أعطه شحنتين');
    expect(phone.lastTo(give)['numbers'], ['DX-2', 'DX-3']);
  });

  testWidgets('ليست معه: لا تُضاف', (tester) async {
    final phone = await openTeam(tester);
    await press(tester, 'مندوبون يعملون معي');
    await press(tester, 'أعطه');
    await press(tester, 'امسح ما في يدك');
    phone.label = 'DX-77';
    await press(tester, 'الكاميرا');
    expect(find.text('DX-77 ليست معك'), findsOneWidget);
    expect(find.text('اختر ما تعطيه'), findsOneWidget);
  });

  testWidgets('من هو تحت غيره يعرف لمن يسلّم نقده، ويتصل به', (tester) async {
    await openDay(
      tester,
      day(const [], state: 'closed', over: {'cash': 40000, 'cashForMain': 40000}),
      answers: {
        'GET /courier-app/team': (_) => {
          'main': {'courierName': 'علي جاسم', 'phone': '07705550199'},
          'members': <Json>[],
        },
      },
    );
    expect(find.text('سلّم نقدك إلى علي جاسم'), findsOneWidget);
    await openAccount(tester);
    expect(find.text('تسلّم إلى علي جاسم'), findsOneWidget);
    await tester.tap(find.byTooltip('حسابي'));
    await tester.pumpAndSettle();
    expect(find.textContaining('مندوبك الرئيسي'), findsOneWidget);
  });

  testWidgets('صار تحت غيره في وسط يومه: ما قبله للمحاسب، وما بعده لمندوبه الرئيسي', (
    tester,
  ) async {
    final phone = await openDay(
      tester,
      day(three, over: {'cash': 90000, 'cashForMain': 40000, 'commission': 2000}),
      answers: {
        'GET /courier-app/team': (_) => {
          'main': {'courierName': 'علي جاسم', 'phone': '07705550199'},
          'members': <Json>[],
        },
      },
    );
    phone.isOffline = true;
    await slide(tester, 'استلمت 50,000');
    await openAccount(tester);
    expect(find.text('تسلّم للمحاسب'), findsOneWidget);
    expect(find.text('48,000'), findsOneWidget);
    expect(find.text('وتسلّم إلى علي جاسم 90,000', findRichText: true), findsOneWidget);
    await tester.pump(const Duration(seconds: 12));
  });

  testWidgets('يوم من تحته لم ينته: يعرف لماذا لا يُعدّ نقده الآن', (tester) async {
    await openDay(
      tester,
      day(const [], state: 'closed', over: {'cash': 40000}),
      answers: {'GET /courier-app/team': (_) => _team(cash: 15000)},
    );
    await press(tester, 'سلّم نقدك للمحاسب');
    expect(find.text('لا يُعدّ نقدك قبل أن ينتهي يوم علي جاسم.'), findsOneWidget);
    expect(find.text('25,000'), findsOneWidget);
  });
}
