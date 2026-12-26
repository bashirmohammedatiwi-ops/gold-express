import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter/widgets.dart';

/// من أي متجر الشحنات. لا يُسأل من له متجر واحد
class FromStore extends StatelessWidget {
  const FromStore(this.stores, {super.key, required this.chosen, required this.onChoose});
  final List<MemberStore> stores;
  final int? chosen;
  final ValueChanged<int> onChoose;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 14,
    children: [
      const Text('من أي متجر؟', style: Texts.strong),
      AppCard.rows([
        for (final store in stores)
          LineRow(
            title: store.name,
            aside: Icon(
              store.id == chosen ? LucideIcons.circleCheck : LucideIcons.circle,
              color: context.palette.link,
            ),
            onTap: () => onChoose(store.id),
          ),
      ]),
    ],
  );
}
