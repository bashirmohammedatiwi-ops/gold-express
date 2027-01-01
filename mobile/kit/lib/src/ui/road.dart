import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import '../format.dart';
import 'theme.dart';

/// محطة في طريق الطلب، بأيقونتها أو بعدد ما فيها الآن
class RoadStop {
  const RoadStop(this.icon, this.name, {this.count, this.onTap});
  final IconData icon;
  final String name;

  /// في الرئيسية: كم طلباً فيها، ويفتحها الضغط
  final int? count;
  final VoidCallback? onTap;
}

/// المحطات الأربع نفسها في الرئيسية وفي صفحة الطلب، فيعرف التاجر المكان من شكله قبل أن يقرأ.
/// [at] محطة هذا الطلب. null: أعداد كل الطلبات، والبارزة ما تحتاج يده
class Road extends StatelessWidget {
  const Road(this.stops, {super.key, this.at, this.calls = false});
  final List<RoadStop> stops;
  final int? at;

  /// المحطة الأولى تنتظر يده الآن
  final bool calls;

  @override
  Widget build(BuildContext context) {
    final here = at;
    final stacks = MediaQuery.textScalerOf(context).scale(1) > 1.45;
    final road = [
      for (final (index, stop) in stops.indexed)
        _Stop(
          stop,
          state: switch (here) {
            null => index == 0 && calls ? _Reached.now : _Reached.later,
            // آخر محطة وصول لا انتظار
            final here when index < here || here == index && index == stops.length - 1 =>
              _Reached.past,
            final here when index == here => _Reached.now,
            _ => _Reached.later,
          },
          isLine: stacks,
        ),
    ];
    final whole = stacks
        ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 6, children: road)
        : Stack(
            children: [
              // خط واحد خلف الدوائر، من وسط الأولى إلى وسط الأخيرة
              Positioned(
                top: 21,
                left: 0,
                right: 0,
                child: FractionallySizedBox(
                  widthFactor: 1 - 1 / stops.length,
                  child: ColoredBox(color: context.palette.line, child: const SizedBox(height: 2)),
                ),
              ),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [for (final stop in road) Expanded(child: stop)],
              ),
            ],
          );
    return here == null
        ? whole
        : Semantics(
            label: '${stops[here].name}، ${here + 1} من ${stops.length}',
            excludeSemantics: true,
            child: whole,
          );
  }
}

enum _Reached { past, now, later }

class _Stop extends StatelessWidget {
  const _Stop(this.stop, {required this.state, required this.isLine});
  final RoadStop stop;
  final _Reached state;
  final bool isLine;

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final (fill, ink, edge) = switch (state) {
      _Reached.past => (palette.goodWash, palette.good, palette.good),
      _Reached.now => (Palette.gold, Palette.onGold, Palette.gold),
      _Reached.later => (palette.panel, palette.link, palette.controlLine),
    };
    final circle = Container(
      width: 44,
      height: 44,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: fill,
        border: Border.all(color: edge, width: 1.6),
      ),
      child: switch (stop.count) {
        final count? => Padding(
          padding: const EdgeInsets.all(4),
          child: FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              formatNumber(count),
              textScaler: TextScaler.noScaling,
              style: Texts.figure.copyWith(fontSize: 19, height: 1.2, color: ink),
            ),
          ),
        ),
        null => Icon(state == _Reached.past ? LucideIcons.check : stop.icon, size: 21, color: ink),
      },
    );
    final name = Text(
      stop.name,
      textAlign: isLine ? TextAlign.start : TextAlign.center,
      style: Texts.small.copyWith(
        color: state == _Reached.later && stop.count == null ? palette.muted : palette.ink,
        fontWeight: state == _Reached.now ? FontWeight.w700 : FontWeight.w600,
        height: 1.35,
      ),
    );
    final content = Padding(
      padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 2),
      child: isLine
          ? Row(
              spacing: 12,
              children: [
                circle,
                Expanded(child: name),
              ],
            )
          : Column(spacing: 6, children: [circle, name]),
    );
    if (stop.onTap == null) return content;
    return MergeSemantics(
      child: Semantics(
        button: true,
        child: InkWell(onTap: stop.onTap, borderRadius: Shape.control, child: content),
      ),
    );
  }
}
