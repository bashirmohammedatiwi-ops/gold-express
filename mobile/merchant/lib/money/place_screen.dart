import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import 'due_rows.dart';

/// أسماء خانات الرصيد التي تُفتح
const placeTitles = {
  DuePlace.waiting: 'ينتظر نقد المندوبين',
  DuePlace.reserved: 'محجوز لدفعة',
  DuePlace.held: 'قيد التحقق',
};

/// شحنات خانة واحدة من الرصيد
class PlaceScreen extends StatelessWidget {
  const PlaceScreen(this.place, {super.key});
  final DuePlace place;

  @override
  Widget build(BuildContext context) => AppScreen(
    title: placeTitles[place] ?? 'مالي',
    onBack: () => context.go('/money'),
    children: [DueRows((payoutId: null, place: place, kind: null))],
  );
}
