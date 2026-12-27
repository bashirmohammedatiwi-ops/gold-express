import 'dart:async';

import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:material_ui/material_ui.dart';

import 'theme.dart';

/// خانة البحث. يصل ما كُتب عندما يتوقف صاحبه لحظة، فلا يُسأل السيرفر مع كل حرف
class SearchBox extends StatefulWidget {
  const SearchBox({
    super.key,
    required this.hint,
    required this.onSearch,
    this.query = '',
    this.focusNode,
    this.autofocus = false,
  }) : onOpen = null;

  /// يشبهها ولا يُكتب فيه: يفتح الشاشة التي تبحث
  const SearchBox.opens({super.key, required this.hint, required VoidCallback this.onOpen})
    : onSearch = _nothing,
      query = '',
      focusNode = null,
      autofocus = false;
  static void _nothing(String _) {}

  final String hint;
  final VoidCallback? onOpen;
  final ValueChanged<String> onSearch;

  /// ما يُبحث عنه الآن. إذا مُسح من خارجها مُسحت الخانة
  final String query;
  final FocusNode? focusNode;
  final bool autofocus;

  @override
  State<SearchBox> createState() => _SearchBoxState();
}

class _SearchBoxState extends State<SearchBox> {
  static const _pause = Duration(milliseconds: 350);
  final _text = TextEditingController();
  Timer? _wait;

  @override
  void didUpdateWidget(SearchBox old) {
    super.didUpdateWidget(old);
    if (old.query.isNotEmpty && widget.query.isEmpty) _text.clear();
  }

  @override
  void dispose() {
    _wait?.cancel();
    _text.dispose();
    super.dispose();
  }

  void _typed(String text) {
    _wait?.cancel();
    _wait = Timer(_pause, () => widget.onSearch(text.trim()));
    setState(() {});
  }

  void _clear() {
    _wait?.cancel();
    _text.clear();
    widget.onSearch('');
    setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final palette = context.palette;
    return Semantics(
      label: widget.hint,
      child: TextField(
        controller: _text,
        focusNode: widget.focusNode,
        autofocus: widget.autofocus,
        readOnly: widget.onOpen != null,
        onTap: widget.onOpen,
        onChanged: _typed,
        textInputAction: TextInputAction.search,
        style: Texts.body,
        decoration: InputDecoration(
          filled: true,
          fillColor: palette.panel,
          // اسم الخانة يقرؤه قارئ الشاشة من label، مرة واحدة
          hint: ExcludeSemantics(
            child: Text(widget.hint, style: Texts.body.copyWith(color: palette.muted)),
          ),
          prefixIcon: Icon(LucideIcons.search, size: 21, color: palette.muted),
          suffixIcon: _text.text.isEmpty
              ? null
              : IconButton(
                  tooltip: 'امسح البحث',
                  onPressed: _clear,
                  icon: Icon(LucideIcons.x, size: 20, color: palette.muted),
                ),
          contentPadding: const EdgeInsets.symmetric(vertical: 13),
          enabledBorder: OutlineInputBorder(
            borderRadius: context.shape.control,
            borderSide: BorderSide(color: palette.controlLine),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: context.shape.control,
            borderSide: const BorderSide(color: Palette.gold, width: 2),
          ),
        ),
      ),
    );
  }
}
