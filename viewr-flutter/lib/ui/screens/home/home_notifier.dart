import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../data/repository.dart';
import '../../../data/ui_video.dart';
import '../../components/states.dart';

class HomeState {
  final UiState<List<UiVideo>> feed;
  final bool loadingMore;
  final List<String> chips;
  final String selectedChip;

  /// videoId → fraction watched (0–1), for the resume bar on cards.
  final Map<String, double> progress;

  const HomeState({
    this.feed = const Loading(),
    this.loadingMore = false,
    this.chips = const ['All'],
    this.selectedChip = 'All',
    this.progress = const {},
  });

  HomeState copyWith({
    UiState<List<UiVideo>>? feed,
    bool? loadingMore,
    List<String>? chips,
    String? selectedChip,
    Map<String, double>? progress,
  }) =>
      HomeState(
        feed: feed ?? this.feed,
        loadingMore: loadingMore ?? this.loadingMore,
        chips: chips ?? this.chips,
        selectedChip: selectedChip ?? this.selectedChip,
        progress: progress ?? this.progress,
      );
}

class HomeNotifier extends Notifier<HomeState> {
  static const _batchSize = 25;
  static const _maxVideos = 500;
  static const _recFetchLimit = 60;

  late final Repository _repo;
  final _seen = <String>{};
  bool _exhausted = false;

  @override
  HomeState build() {
    _repo = ref.read(repositoryProvider);
    // Defer until after build() returns — touching `state` during build (which
    // _refresh/_loadChips do) reads an uninitialized provider and throws.
    Future.microtask(() {
      _loadChips();
      _refresh();
    });
    return const HomeState();
  }

  Future<void> _loadChips() async {
    final fetched = await _repo.chips();
    state = state.copyWith(
      chips: ['All', ...fetched.where((c) => c.isNotEmpty && c != 'All')],
    );
  }

  void selectChip(String chip) {
    if (chip == state.selectedChip) return;
    state = state.copyWith(selectedChip: chip);
    _refresh();
  }

  Future<void> refresh() => _refresh();

  Future<void> _refresh() async {
    state = state.copyWith(feed: const Loading(), loadingMore: false);
    _seen.clear();
    _exhausted = false;
    final tag = state.selectedChip == 'All' ? '' : state.selectedChip;
    // Kick off the (slower) Shorts-filter fetch in parallel; first paint does not
    // wait on it — leaked Shorts are dropped below once it resolves.
    final shortIdsFuture = _repo.shortFilterIds();
    try {
      // Exclude recently-shown videos (persisted across launches) so the first
      // feed already skips repeats.
      final recent = _repo.recentFeedIds();
      final videos =
          await _repo.homeCore(limit: _batchSize, exclude: recent, tag: tag);
      _seen.addAll(videos.map((v) => v.videoId));
      await _repo.rememberFeedIds(videos.map((v) => v.videoId).toList());
      state = state.copyWith(feed: Success(videos), progress: const {});
      // Warm the top few so the first tap plays fast (cold extraction is the
      // dominant start-up cost).
      _repo.prewarm(videos.map((v) => v.videoId));
      _loadProgress(videos);
    } catch (e) {
      state = state.copyWith(
          feed: Failure(_message(e).isEmpty
              ? "Couldn't load recommendations"
              : _message(e)));
      return;
    }
    // Refine: drop any rows that turned out to be Shorts. Applied to whatever is
    // on screen now, so it's safe even if the user already triggered loadMore.
    final shortIds = await shortIdsFuture;
    if (shortIds.isEmpty) return;
    final cur = state.feed;
    if (cur is Success<List<UiVideo>>) {
      final filtered =
          cur.data.where((v) => !shortIds.contains(v.videoId)).toList();
      if (filtered.length != cur.data.length) {
        state = state.copyWith(feed: Success(filtered));
      }
    }
  }

  Future<void> loadMore() async {
    final feed = state.feed;
    if (feed is! Success<List<UiVideo>>) return;
    final current = feed.data;
    if (state.loadingMore || _exhausted || current.length >= _maxVideos) return;
    state = state.copyWith(loadingMore: true);
    final tag = state.selectedChip == 'All' ? '' : state.selectedChip;
    try {
      final more = await _repo.recommendations(_recFetchLimit,
          exclude: _seen.toList(), tag: tag);
      final fresh = more.where((v) => _seen.add(v.videoId)).take(_batchSize).toList();
      if (fresh.isEmpty) {
        _exhausted = true;
      } else {
        await _repo.rememberFeedIds(fresh.map((v) => v.videoId).toList());
        final combined = [...current, ...fresh].take(_maxVideos).toList();
        state = state.copyWith(feed: Success(combined));
        _loadProgress(fresh);
      }
    } catch (_) {
      // keep current page; a later scroll retries
    }
    state = state.copyWith(loadingMore: false);
  }

  /// Fetch resume progress for [videos] and merge into state (best-effort).
  Future<void> _loadProgress(List<UiVideo> videos) async {
    final fractions = await _repo.progressFractions(videos);
    if (fractions.isEmpty) return;
    state = state.copyWith(progress: {...state.progress, ...fractions});
  }

  // ── Card "..." menu actions ────────────────────────────────────────────────

  Future<void> saveLater(UiVideo v) async {
    try {
      await _repo.saveLaterCard(v);
    } catch (_) {}
  }

  /// Hide this video and tell the rec engine we're not interested.
  Future<void> notInterested(UiVideo v) async {
    _removeFromFeed((x) => x.videoId == v.videoId);
    try {
      await _repo.notInterested(v);
    } catch (_) {}
  }

  /// Hide every card from this channel and mute it going forward.
  Future<void> blockChannel(UiVideo v) async {
    _removeFromFeed((x) => x.author == v.author);
    try {
      await _repo.blockChannel(v);
    } catch (_) {}
  }

  void _removeFromFeed(bool Function(UiVideo) match) {
    final feed = state.feed;
    if (feed is! Success<List<UiVideo>>) return;
    state = state.copyWith(
        feed: Success(feed.data.where((v) => !match(v)).toList()));
  }

  String _message(Object e) =>
      e is Exception ? e.toString().replaceFirst('Exception: ', '') : e.toString();
}

final homeNotifierProvider =
    NotifierProvider<HomeNotifier, HomeState>(HomeNotifier.new);
