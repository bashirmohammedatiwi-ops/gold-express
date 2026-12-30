import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'submit.dart';
import 'ui/button.dart';
import 'ui/card.dart';
import 'ui/feedback.dart';

/// ما قُرئ من قائمة طويلة، ومن أين تكمل
class Paged<T> {
  const Paged(this.items, this.nextCursor);

  Paged.fromJson(Json json, T Function(Json) read)
    : items = [for (final item in json['items'] as List) read(item as Json)],
      nextCursor = json['nextCursor'] as int?;

  final List<T> items;

  /// null في آخر صفحة
  final int? nextCursor;
}

/// قائمة تُقرأ من السيرفر صفحة بعد صفحة
abstract class PagedNotifier<T> extends AsyncNotifier<Paged<T>> {
  Future<Paged<T>> read(int? cursor);

  @override
  Future<Paged<T>> build() => read(null);

  Future<void> more() async {
    final shown = await future;
    if (!ref.mounted || shown.nextCursor == null) return;
    final next = await read(shown.nextCursor);
    // قد يتبدل مكان العمل أو تتجدد الصفحة الأولى أثناء جلب الصفحة التالية.
    if (!ref.mounted || state.isLoading || !identical(state.value, shown)) return;
    state = AsyncData(Paged([...shown.items, ...next.items], next.nextCursor));
  }
}

/// القائمة في بطاقة، وتحتها زر الأقدم إذا بقي منه شيء
class PagedRows<T> extends StatefulWidget {
  const PagedRows(
    this.pages, {
    super.key,
    required this.emptyText,
    required this.onRetry,
    required this.onMore,
    required this.row,
    this.isApart = false,
    this.moreLabel = 'عرض الأقدم',
    this.isSliver = false,
  }) : assert(!isSliver || isApart);

  final AsyncValue<Paged<T>> pages;
  final String emptyText;
  final VoidCallback onRetry;
  final Future<void> Function() onMore;
  final Widget Function(T item) row;

  /// كل واحد بطاقة وحده، لا سطراً في بطاقة واحدة
  final bool isApart;
  final String moreLabel;
  final bool isSliver;

  @override
  State<PagedRows<T>> createState() => _PagedRowsState<T>();
}

class _PagedRowsState<T> extends State<PagedRows<T>> with Submitting {
  @override
  Widget build(BuildContext context) {
    final page = widget.pages.value;
    if (widget.isSliver && page != null && page.items.isNotEmpty) {
      final tail = _tail(page);
      return SliverList.builder(
        itemCount: page.items.length + tail.length,
        itemBuilder: (context, index) {
          final isRow = index < page.items.length;
          return Padding(
            padding: EdgeInsets.only(top: index == 0 ? 0 : 12),
            child: isRow ? widget.row(page.items[index]) : tail[index - page.items.length],
          );
        },
      );
    }
    final content = Loaded(
      widget.pages,
      onRetry: widget.onRetry,
      builder: (page) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 14,
        children: [
          page.items.isEmpty
              ? AppCard(children: [Text(widget.emptyText)])
              : widget.isApart
              ? Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  spacing: 12,
                  children: [for (final item in page.items) widget.row(item)],
                )
              : AppCard.rows([for (final item in page.items) widget.row(item)]),
          ..._tail(page),
        ],
      ),
    );
    return widget.isSliver ? SliverToBoxAdapter(child: content) : content;
  }

  List<Widget> _tail(Paged<T> page) => [
    ?failureNotice,
    if (page.nextCursor != null)
      AppButton(
        widget.moreLabel,
        kind: ButtonKind.quiet,
        isBusy: isBusy,
        onPressed: () => submit(widget.onMore),
      ),
  ];
}
