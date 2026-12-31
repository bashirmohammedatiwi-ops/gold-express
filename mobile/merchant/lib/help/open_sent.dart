import 'package:dahab_kit/dahab_kit.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

/// بعد الإرسال يرى طلبه نفسه، وفيه متى نرد
void openSent(BuildContext context, OwnProblemSent sent, {bool replaces = true}) {
  final path = '/help/tickets/${sent.ticket.id}';
  if (!sent.isNew) showToast(context, 'كتبت لنا عن هذا من قبل، وهذه رسالتك');
  if (replaces) {
    context.pushReplacement(path);
  } else {
    context.push(path);
  }
}

void backToHelp(BuildContext context) => context.canPop() ? context.pop() : context.go('/help');
