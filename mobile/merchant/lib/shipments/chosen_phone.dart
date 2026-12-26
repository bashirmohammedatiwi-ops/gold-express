import 'package:dahab_kit/dahab_kit.dart';
import 'package:material_ui/material_ui.dart';

/// الهاتف بعد كتابته: كبير يُقرأ على الزبون، وبجانبه تغييره
class ChosenPhone extends StatelessWidget {
  const ChosenPhone(this.phone, {super.key, required this.onChange});
  final String phone;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('هاتف الزبون', style: Texts.small.copyWith(color: Palette.onHeroMuted)),
            FittedBox(
              child: Text(
                formatPhone(phone),
                textDirection: TextDirection.ltr,
                style: Texts.figure.copyWith(fontSize: 28, color: Palette.onHero),
              ),
            ),
          ],
        ),
      ),
      HeaderAction(LucideIcons.pencil, 'غيّر الهاتف', onChange),
    ],
  );
}
