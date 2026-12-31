import 'package:dahab_kit/dahab_kit.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'shipment_data.dart';

String areaText(OwnArea area) => '${area.name}، ${area.governorate.label}';

/// المنطقة من قائمتنا دائماً، ومعها محافظتها، فلا يلتبس اسمان متشابهان
class AreaField extends StatelessWidget {
  const AreaField({
    super.key,
    required this.area,
    required this.onChosen,
    this.governorate,
    this.error,
  });
  final OwnArea? area;

  /// مناطقها أولاً. ومن كتب اسم غيرها يجدها أيضاً
  final Governorate? governorate;
  final ValueChanged<OwnArea> onChosen;
  final String? error;

  Future<void> _choose(BuildContext context) async {
    final chosen = await showSheet<OwnArea>(context, title: _name, child: _AreaSearch(governorate));
    if (chosen != null && context.mounted) onChosen(chosen);
  }

  String get _name => switch (governorate) {
    final governorate? => 'المنطقة في ${governorate.label}',
    null => 'المنطقة',
  };

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    final area = this.area;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 6,
      children: [
        Text(_name, style: Texts.body.copyWith(fontWeight: FontWeight.w600)),
        Semantics(
          button: true,
          child: InkWell(
            borderRadius: Shape.control,
            onTap: () => _choose(context),
            child: InputDecorator(
              decoration: InputDecoration(
                filled: true,
                fillColor: palette.panel,
                contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 15),
                suffixIcon: Icon(LucideIcons.chevronDown, color: palette.muted),
                enabledBorder: OutlineInputBorder(
                  borderRadius: Shape.control,
                  borderSide: BorderSide(color: error == null ? palette.controlLine : palette.bad),
                ),
              ),
              child: Text(
                switch (area) {
                  null => 'اختر المنطقة',
                  final area when area.governorate == governorate => area.name,
                  final area => areaText(area),
                },
                style: Texts.body.copyWith(
                  fontSize: 17,
                  color: area == null ? palette.muted : palette.ink,
                ),
              ),
            ),
          ),
        ),
        if (error case final error?) Text(error, style: Texts.small.copyWith(color: palette.bad)),
      ],
    );
  }
}

class _AreaSearch extends ConsumerStatefulWidget {
  const _AreaSearch(this.governorate);
  final Governorate? governorate;
  @override
  ConsumerState<_AreaSearch> createState() => _AreaSearchState();
}

class _AreaSearchState extends ConsumerState<_AreaSearch> {
  /// يكفي للاختيار، والباقي يظهر بحرف آخر
  static const _most = 30;
  List<String> _terms = const [];
  List<OwnArea>? _source;
  final _labels = <int, String>{};

  /// «البصرة حي الحسين» و«الحسين البصرة» يبحثان في الحقلين معاً.
  Iterable<OwnArea> _results(List<OwnArea> areas) {
    final own = widget.governorate;
    if (_terms.isEmpty) return areas.where((area) => own == null || area.governorate == own);
    if (!identical(areas, _source)) {
      _labels.clear();
      _source = areas;
    }
    final found = areas.where((area) {
      final label = _labels.putIfAbsent(area.id, () => foldArabic(areaText(area)));
      return _terms.every((term) => label.contains(term));
    }).toList();
    return [
      ...found.where((area) => area.governorate == own),
      ...found.where((area) => area.governorate != own),
    ];
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    spacing: 10,
    children: [
      SearchBox(
        hint: widget.governorate == null ? 'اسم المنطقة أو المحافظة' : 'اسم المنطقة',
        autofocus: true,
        onSearch: (text) => setState(() {
          _terms = foldArabic(text)
              .split(RegExp(r'[،,\s]+'))
              .where((word) => word.isNotEmpty)
              .toList();
        }),
      ),
      Loaded(
        ref.watch(areasProvider),
        onRetry: () => ref.invalidate(areasProvider),
        builder: (areas) {
          final found = _results(areas).take(_most + 1).toList();
          return found.isEmpty
              ? const Notice('ليست في قائمتنا. جرب جزءاً من اسمها، أو اختر أقرب منطقة إليها.')
              : Column(
                  children: [
                    for (final area in found.take(_most))
                      LineRow(
                        title: area.name,
                        note: area.governorate.label,
                        onTap: () => Navigator.pop(context, area),
                      ),
                    if (found.length > _most)
                      const Text(
                        'اكتب جزءًا من اسم المحافظة أو المنطقة لتضييق البحث.',
                        style: Texts.small,
                      ),
                  ],
                );
        },
      ),
    ],
  );
}
