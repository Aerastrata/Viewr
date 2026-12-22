import 'dart:async';

import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/providers.dart';
import '../../../data/ui_video.dart';
import '../../nav/routes.dart';
import '../../components/states.dart';
import '../../components/video_feed.dart';
import '../../components/viewr_header.dart' show kWideLayoutBreakpoint;

final _searchProvider =
    FutureProvider.autoDispose.family<List<UiVideo>, String>((ref, q) async {
  if (q.trim().isEmpty) return const [];
  return ref.read(repositoryProvider).search(q.trim());
});

final _suggestProvider =
    FutureProvider.autoDispose.family<List<String>, String>((ref, q) async {
  if (q.trim().isEmpty) return const [];
  return ref.read(repositoryProvider).suggestions(q.trim());
});

class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen(
      {super.key, required this.onOpenVideo, this.initialQuery = ''});
  final void Function(String videoId) onOpenVideo;

  /// When set (web: submitted from the persistent top-bar search), the page opens
  /// straight to results for this query instead of the empty search view.
  final String initialQuery;

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  final _controller = TextEditingController();
  final _focus = FocusNode();
  Timer? _debounce;

  String _typed = ''; // debounced current text (drives suggestions)
  String _submitted = ''; // last submitted query (drives results)

  @override
  void initState() {
    super.initState();
    if (widget.initialQuery.isNotEmpty) {
      _controller.text = widget.initialQuery;
      _typed = widget.initialQuery;
      _submitted = widget.initialQuery;
    }
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 220), () {
      if (mounted) setState(() => _typed = value);
    });
    // Typing again drops out of the results view back into suggestions.
    if (_submitted.isNotEmpty) setState(() => _submitted = '');
  }

  Future<void> _submit(String query) async {
    final q = query.trim();
    if (q.isEmpty) return;
    if (ref.read(settingsProvider.notifier).boolOr('storeSearchHistory', false)) {
      await ref.read(settingsStoreProvider).addRecentSearch(q);
    }
    _controller.text = q;
    _controller.selection =
        TextSelection.collapsed(offset: _controller.text.length);
    _focus.unfocus();
    setState(() {
      _typed = q;
      _submitted = q;
    });
  }

  /// The ↖ affordance: drop the term into the box for editing, don't search yet.
  void _fill(String query) {
    _controller.text = query;
    _controller.selection =
        TextSelection.collapsed(offset: _controller.text.length);
    _focus.requestFocus();
    setState(() {
      _typed = query;
      _submitted = '';
    });
  }

  @override
  Widget build(BuildContext context) {
    // Wide/web: the persistent chrome top bar holds the search field, so this
    // page shows only results (no AppBar/input). Phones keep the in-page input.
    final wide = MediaQuery.sizeOf(context).width >= kWideLayoutBreakpoint;
    return Scaffold(
      appBar: wide
          ? null
          : AppBar(
              titleSpacing: 0,
              title: TextField(
                controller: _controller,
                focusNode: _focus,
                autofocus: true,
                textInputAction: TextInputAction.search,
                decoration: const InputDecoration(
                  hintText: 'Search Viewr',
                  border: InputBorder.none,
                ),
                onChanged: _onChanged,
                onSubmitted: _submit,
              ),
              actions: [
                if (_controller.text.isNotEmpty)
                  IconButton(
                    icon: const Icon(LucideIcons.x),
                    onPressed: () => setState(() {
                      _controller.clear();
                      _typed = '';
                      _submitted = '';
                      _focus.requestFocus();
                    }),
                  ),
              ],
            ),
      body: _buildBody(),
    );
  }

  Widget _buildBody() {
    // Results view — a query has been submitted.
    if (_submitted.isNotEmpty) {
      return ref.watch(_searchProvider(_submitted)).when(
            loading: () => const LoadingBox(),
            error: (e, _) => ErrorBox(
              message: e.toString().replaceFirst('Exception: ', ''),
              onRetry: () => ref.invalidate(_searchProvider(_submitted)),
            ),
            data: (videos) => videos.isEmpty
                ? const EmptyBox(message: 'No results.')
                : VideoFeed(
                    videos: videos,
                    onOpenVideo: widget.onOpenVideo,
                    onOpenChannel: (v) =>
                        context.push(Routes.channel(v.authorId)),
                  ),
          );
    }

    // Nothing typed — show local search history.
    if (_typed.trim().isEmpty) {
      final history = ref.read(settingsStoreProvider).recentSearches;
      if (history.isEmpty) {
        return const EmptyBox(message: 'Search for videos and channels.');
      }
      return ListView(
        children: [
          for (final q in history)
            _SuggestionTile(
              text: q,
              icon: LucideIcons.history,
              onTap: () => _submit(q),
              onFill: () => _fill(q),
              onRemove: () async {
                await ref.read(settingsStoreProvider).removeRecentSearch(q);
                setState(() {});
              },
            ),
        ],
      );
    }

    // Typing — show live suggestions, unless the profile turned them off.
    if (!ref.read(settingsProvider.notifier).boolOr('searchSuggestions', true)) {
      return const SizedBox.shrink();
    }
    return ref.watch(_suggestProvider(_typed)).maybeWhen(
          data: (list) => ListView(
            children: [
              for (final s in list)
                _SuggestionTile(
                  text: s,
                  icon: LucideIcons.search,
                  onTap: () => _submit(s),
                  onFill: () => _fill(s),
                ),
            ],
          ),
          orElse: () => const SizedBox.shrink(),
        );
  }
}

class _SuggestionTile extends StatelessWidget {
  const _SuggestionTile({
    required this.text,
    required this.icon,
    required this.onTap,
    required this.onFill,
    this.onRemove,
  });
  final String text;
  final IconData icon;
  final VoidCallback onTap;
  final VoidCallback onFill;
  final VoidCallback? onRemove;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Row(
          children: [
            Icon(icon, size: 22, color: muted),
            const SizedBox(width: 16),
            Expanded(
              child: Text(text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 16)),
            ),
            if (onRemove != null)
              _iconBtn(LucideIcons.x, muted, onRemove!),
            _iconBtn(LucideIcons.arrowUpLeft, muted, onFill),
          ],
        ),
      ),
    );
  }

  Widget _iconBtn(IconData icon, Color color, VoidCallback onTap) => InkResponse(
        onTap: onTap,
        radius: 22,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
          child: Icon(icon, size: 20, color: color),
        ),
      );
}
