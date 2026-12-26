import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'old_balance_data.dart';

/// باب كشفه القديم من «مالي» ومن الرئيسية
class OldBalanceCard extends StatelessWidget {
  const OldBalanceCard(this.page, {super.key});
  final OwnOpeningPage page;

  @override
  Widget build(BuildContext context) {
    final statement = page.statement;
    void open() => context.go('/money/old');
    if (!needsAnswer(page)) {
      return AppCard.rows([LineRow(title: 'رصيدك من النظام القديم', onTap: open)]);
    }
    return AppCard(
      tone: CardTone.waiting,
      children: [
        Text(
          statement == null || page.requests.isNotEmpty
              ? 'رصيدك القديم فيه طلب ينتظر موافقتك'
              : statement.balance < 0
              ? 'عليك من النظام القديم: ${formatNumber(statement.balance.abs())}'
              : 'رصيدك من النظام القديم: ${formatNumber(statement.balance)}',
          style: Texts.strong,
        ),
        const Text('راجعه ووافق عليه، أو قل لنا ما الخطأ.'),
        AppButton('افتح كشفك القديم', onPressed: open),
      ],
    );
  }
}
