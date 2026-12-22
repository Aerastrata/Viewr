import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../data/models/library.dart';
import '../../../data/models/video.dart';
import '../../../data/repository.dart';
import '../../../data/ui_video.dart';
import '../../../playback/playback_controller.dart';

class WatchData {
  final VideoDetail detail;
  final List<UiVideo> related;
  final bool liked;
  final bool saved;
  final bool subscribed;
  final String notifyLevel;
  final int dislikeCount;
  final List<Comment> comments;
  final int? commentCount;

  const WatchData({
    required this.detail,
    required this.related,
    this.liked = false,
    this.saved = false,
    this.subscribed = false,
    this.notifyLevel = 'all',
    this.dislikeCount = 0,
    this.comments = const [],
    this.commentCount,
  });
}

/// Start the shared player on [videoId] from its saved position. The DASH URL
/// only needs the id (the backend resolves formats server-side), so this doesn't
/// wait on the ~2s detail fetch. Shared by the deferred-nav launcher (which
/// awaits readiness before navigating) and the watch screen's direct fallback.
Future<void> startPlayback(
    Repository repo, PlaybackController playback, String videoId) async {
  final resume = await repo.progress(videoId); // fast (~50ms)
  playback.recordNav(videoId);
  // Seed the media notification + mini-player from the tapped card if we've seen
  // it in a feed this session. Playback opens ~2s ahead of the watch detail
  // fetch, and better_player binds the notification's title/author/artwork at
  // open with no way to update them afterward — so opening with empty strings is
  // what left the notification as a bare "Viewr" with no artwork. Falls back to
  // the id-derived thumbnail (and empty text, refreshed by updateNowPlaying).
  final card = repo.seen(videoId);
  // The controller resolves the actual stream source per engine (full DASH
  // manifest for ExoPlayer, direct video+audio pair for media_kit).
  await playback.play(
    NowPlaying(
      videoId: videoId,
      title: card?.title ?? '',
      author: card?.author ?? '',
      authorId: card?.authorId ?? '',
      url: '',
      mimeType: null,
      thumbnailUrl: (card?.thumbnailUrl.isNotEmpty ?? false)
          ? card!.thumbnailUrl
          : Media.thumbFromId(videoId),
    ),
    Duration(milliseconds: (resume * 1000).round()),
  );
}

/// Loads a video's detail + "up next" for the watch page. Playback is normally
/// already running (started by the launcher before navigation); only starts it
/// here as a fallback for direct navigation (e.g. deep links).
final watchProvider =
    FutureProvider.family<WatchData, String>((ref, videoId) async {
  final repo = ref.read(repositoryProvider);
  final playback = ref.read(playbackControllerProvider);

  if (!playback.isCurrent(videoId)) {
    await startPlayback(repo, playback, videoId);
  }

  final detail = await repo.video(videoId);
  // Live streams aren't DASH — correct the source once we know.
  if (detail.liveNow) {
    final live = repo.playbackUrl(detail);
    if (live != null) await playback.switchSourceUrl(live);
  }
  // Fill in the now-playing chrome (mini-player title/author) with real data.
  playback.updateNowPlaying(
    videoId: videoId,
    title: detail.title,
    author: detail.author,
    authorId: detail.authorId,
  );
  // Record the watch so the rec engine learns from it (fire-and-forget), unless
  // the profile has turned off watch history.
  if (ref.read(settingsProvider.notifier).boolOr('storeWatchHistory', true)) {
    repo.recordWatch(detail.videoId, detail.title, detail.author);
  }
  final related = repo.related(detail);
  // Warm the top "up next" so the next tap plays fast.
  repo.prewarm(related.map((v) => v.videoId));

  // Fetch the interactive state for the details page in parallel.
  final likedSavedF = repo.likedAndSaved(videoId);
  final dislikesF = repo.dislikes(videoId);
  final subscribedF = repo.isSubscribed(detail.authorId);
  final notifyF = repo.notifyLevel(detail.authorId);
  final commentsF = repo.comments(videoId);
  final (liked, saved) = await likedSavedF;
  final commentsResp = await commentsF;

  return WatchData(
    detail: detail,
    related: related,
    liked: liked,
    saved: saved,
    subscribed: await subscribedF,
    notifyLevel: await notifyF,
    dislikeCount: await dislikesF,
    comments: commentsResp.comments,
    commentCount: commentsResp.commentCount,
  );
},
    // Don't let Riverpod 3 auto-retry a failed load — a video the player can't
    // open would otherwise re-hit the server on an escalating backoff.
    retry: (_, __) => null);
