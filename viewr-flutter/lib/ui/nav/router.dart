import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:iconify_flutter/icons/lucide.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/providers.dart';
import '../../data/repository.dart';
import '../components/viewr_header.dart' show ViewrWordmark, kWideLayoutBreakpoint;
import '../../data/session.dart';
import '../components/animated_line_icon.dart';
import '../components/mini_player.dart';
import '../components/web_menus.dart';
import '../screens/account/account_screen.dart';
import '../screens/channel/channel_screen.dart';
import '../screens/clips/clips_screen.dart';
import '../screens/explore/explore_screen.dart';
import '../screens/home/home_screen.dart';
import '../screens/library/library_screen.dart';
import '../screens/library/history_screen.dart';
import '../screens/library/library_list_screen.dart';
import '../screens/login/login_screen.dart';
import '../screens/notifications/notifications_screen.dart';
import '../screens/onboarding/onboarding_screen.dart';
import '../screens/search/search_screen.dart';
import '../screens/subscriptions/subscriptions_screen.dart';
import '../screens/watch/watch_notifier.dart';
import '../screens/watch/watch_screen.dart';
import 'routes.dart';

final _rootKey = GlobalKey<NavigatorState>();
final _shellKey = GlobalKey<NavigatorState>();

/// Open a video the YouTube way: start buffering, show the top loading bar, and
/// only navigate to the watch page once the first frame is ready — so the page
/// flips in already-playing instead of showing a spinner. Guarded against
/// double-launch. Navigates even on timeout so the watch screen can take over.
Future<void> _openVideo(BuildContext context, String videoId) async {
  final container = ProviderScope.containerOf(context, listen: false);
  final launch = container.read(videoLaunchProvider.notifier);
  if (container.read(videoLaunchProvider)) return; // already preparing
  final repo = container.read(repositoryProvider);
  final playback = container.read(playbackControllerProvider);

  launch.set(true);
  try {
    await startPlayback(repo, playback, videoId);
    // Prefetch the watch details now, in parallel — startPlayback has already
    // set `current`, so watchProvider won't re-open playback; it just races the
    // detail/comments fetch so the page isn't blank when it appears.
    container.read(watchProvider(videoId).future).then((_) {}, onError: (_) {});
    // Wait only briefly for a first frame so navigation happens fast; the watch
    // screen mounts the video surface and playback continues there.
    await playback.awaitReady(timeout: const Duration(milliseconds: 1200));
  } catch (_) {
  } finally {
    launch.set(false);
  }
  if (context.mounted) context.push(Routes.watch(videoId));
}

GoRouter buildRouter() => GoRouter(
      navigatorKey: _rootKey,
      initialLocation: Routes.home,
      redirect: (context, state) {
        final loggedIn = session.isLoggedIn;
        final atLogin = state.matchedLocation == Routes.login;
        final atOnboarding = state.matchedLocation == Routes.onboarding;
        if (!loggedIn) return atLogin ? null : Routes.login;
        if (atLogin) return Routes.home;
        // First run: guide new users through source setup once.
        if (!session.onboardingDone && !atOnboarding) return Routes.onboarding;
        if (atOnboarding && session.onboardingDone) return Routes.home;
        return null;
      },
      routes: [
        GoRoute(
          path: Routes.login,
          builder: (context, state) =>
              LoginScreen(onLoggedIn: () => context.go(Routes.home)),
        ),
        GoRoute(
          path: Routes.onboarding,
          builder: (context, state) =>
              OnboardingScreen(onDone: () => context.go(Routes.home)),
        ),
        GoRoute(
          parentNavigatorKey: _rootKey,
          path: '/watch/:id',
          builder: (context, state) => _WebChrome(
            child: WatchScreen(
              videoId: state.pathParameters['id']!,
              onOpenVideo: (id) => _openVideo(context, id),
            ),
          ),
        ),
        GoRoute(
          parentNavigatorKey: _rootKey,
          path: '/channel/:id',
          builder: (context, state) => _WebChrome(
            child: ChannelScreen(
              channelId: state.pathParameters['id']!,
              onOpenVideo: (id) => _openVideo(context, id),
            ),
          ),
        ),
        GoRoute(
          parentNavigatorKey: _rootKey,
          path: Routes.account,
          builder: (context, state) =>
              AccountScreen(onLoggedOut: () => context.go(Routes.login)),
        ),
        GoRoute(
          parentNavigatorKey: _rootKey,
          path: Routes.search,
          builder: (context, state) => _WebChrome(
            child: SearchScreen(
              initialQuery: state.uri.queryParameters['q'] ?? '',
              onOpenVideo: (id) => _openVideo(context, id),
            ),
          ),
        ),
        GoRoute(
          parentNavigatorKey: _rootKey,
          path: Routes.notifications,
          builder: (context, state) =>
              NotificationsScreen(onOpenVideo: (id) => _openVideo(context, id)),
        ),
        StatefulShellRoute.indexedStack(
          parentNavigatorKey: _rootKey,
          builder: (context, state, shell) => _ShellScaffold(shell: shell),
          branches: [
            StatefulShellBranch(
              navigatorKey: _shellKey,
              routes: [
                GoRoute(
                  path: Routes.home,
                  builder: (context, state) => HomeScreen(
                    onOpenVideo: (id) => _openVideo(context, id),
                    onOpenAccount: () => context.push(Routes.account),
                    onOpenSearch: () => context.push(Routes.search),
                    onOpenNotifications: () =>
                        context.push(Routes.notifications),
                  ),
                ),
              ],
            ),
            StatefulShellBranch(routes: [
              GoRoute(
                path: Routes.clips,
                builder: (context, state) => ClipsScreen(
                  onOpenVideo: (id) => _openVideo(context, id),
                  onOpenSearch: () => context.push(Routes.search),
                  onOpenChannel: (id) => context.push(Routes.channel(id)),
                ),
              ),
            ]),
            StatefulShellBranch(routes: [
              GoRoute(
                path: Routes.explore,
                builder: (context, state) => ExploreScreen(
                  onOpenVideo: (id) => _openVideo(context, id),
                  onOpenChannel: (v) => context.push(Routes.channel(v.authorId)),
                ),
              ),
            ]),
            StatefulShellBranch(routes: [
              GoRoute(
                path: Routes.subscriptions,
                builder: (context, state) => SubscriptionsScreen(
                    onOpenVideo: (id) => _openVideo(context, id)),
              ),
            ]),
            StatefulShellBranch(routes: [
              GoRoute(
                path: Routes.library,
                builder: (context, state) =>
                    LibraryScreen(onOpenVideo: (id) => _openVideo(context, id)),
              ),
            ]),
            // Library sub-sections — branches so the wide side-nav persists when
            // navigating to them (they live inside Library on the mobile nav).
            StatefulShellBranch(routes: [
              GoRoute(
                path: Routes.history,
                builder: (context, state) => HistoryScreen(
                  future: _repo(context).history(),
                  onOpenVideo: (id) => _openVideo(context, id),
                ),
              ),
            ]),
            StatefulShellBranch(routes: [
              GoRoute(
                path: Routes.watchLater,
                builder: (context, state) => LibraryListScreen(
                  title: 'Watch later',
                  future: _repo(context).watchLater(),
                  onOpenVideo: (id) => _openVideo(context, id),
                ),
              ),
            ]),
            StatefulShellBranch(routes: [
              GoRoute(
                path: Routes.liked,
                builder: (context, state) => LibraryListScreen(
                  title: 'Liked videos',
                  future: _repo(context).liked(),
                  onOpenVideo: (id) => _openVideo(context, id),
                ),
              ),
            ]),
          ],
        ),
      ],
    );

Repository _repo(BuildContext context) =>
    ProviderScope.containerOf(context, listen: false).read(repositoryProvider);

class _ShellScaffold extends StatefulWidget {
  const _ShellScaffold({required this.shell});
  final StatefulNavigationShell shell;

  @override
  State<_ShellScaffold> createState() => _ShellScaffoldState();
}

class _ShellScaffoldState extends State<_ShellScaffold> {
  // Whether the wide-layout side nav shows full rows (labels) or collapses to an
  // icon-only rail. Toggled by the top-bar hamburger, YouTube-style.
  bool _railExpanded = true;

  @override
  Widget build(BuildContext context) {
    final shell = widget.shell;
    // Android back: from any tab other than Home, go to Home instead of leaving
    // the app; only a back press while already on Home exits. (Pushed routes like
    // watch/search sit above the shell and pop normally before this applies.)
    final onHome = shell.currentIndex == 0;
    return PopScope(
      canPop: onHome,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) shell.goBranch(0);
      },
      // Wide (web/desktop): a left side-nav like the web layout. Narrow (phone):
      // the bottom nav. The mini player docks accordingly.
      child: LayoutBuilder(
        builder: (context, constraints) {
          final mini = MiniPlayer(
            onExpand: (videoId) => context.push(Routes.watch(videoId)),
          );
          if (constraints.maxWidth >= kWideLayoutBreakpoint) {
            // Web-style layout: full-width top bar, persistent left sidebar,
            // content to the right with the mini player docked below it.
            return Scaffold(
              // No divider lines between the top bar / sidebar / content — the
              // React web blends them by background colour (bg-yt-bg), no borders.
              body: Column(
                children: [
                  _WebTopbar(
                    onHome: () => shell.goBranch(0),
                    onToggleRail: () =>
                        setState(() => _railExpanded = !_railExpanded),
                  ),
                  Expanded(
                    child: Row(
                      children: [
                        _WebSidebar(
                          selectedIndex: shell.currentIndex,
                          onSelect: (b) => shell.goBranch(b,
                              initialLocation: b == shell.currentIndex),
                          expanded: _railExpanded,
                        ),
                        Expanded(
                          child: Column(children: [Expanded(child: shell), mini]),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          }
          return Scaffold(
            body: shell,
            bottomNavigationBar: Column(
              mainAxisSize: MainAxisSize.min,
              children: [mini, _AnimatedNavBar(shell: shell)],
            ),
          );
        },
      ),
    );
  }
}

/// Branch index (matching [_WebSidebar._items]) → route path, so the watch page's
/// sidebar can navigate with context.go while living outside the shell.
String _branchRoute(int branch) {
  switch (branch) {
    case 1:
      return Routes.clips;
    case 2:
      return Routes.explore;
    case 3:
      return Routes.subscriptions;
    case 4:
      return Routes.library;
    case 5:
      return Routes.history;
    case 6:
      return Routes.watchLater;
    case 7:
      return Routes.liked;
    default:
      return Routes.home;
  }
}

/// Wraps the watch page in the web chrome (top bar + sidebar) on wide layouts so
/// it matches the rest of the site; on phones it's the bare full-screen player.
/// Hides the chrome while the player is fullscreen so the video covers the screen.
class _WebChrome extends ConsumerStatefulWidget {
  const _WebChrome({required this.child});
  final Widget child;
  @override
  ConsumerState<_WebChrome> createState() => _WebChromeState();
}

class _WebChromeState extends ConsumerState<_WebChrome> {
  bool _railExpanded = true;

  @override
  Widget build(BuildContext context) {
    final playback = ref.watch(playbackControllerProvider);
    return ValueListenableBuilder<bool>(
      valueListenable: playback.fullscreen,
      builder: (context, fullscreen, _) {
        if (fullscreen) return widget.child;
        return LayoutBuilder(
          builder: (context, constraints) {
            if (constraints.maxWidth < kWideLayoutBreakpoint) return widget.child;
            return Scaffold(
              body: Column(
                children: [
                  _WebTopbar(
                    onHome: () => context.go(Routes.home),
                    onToggleRail: () =>
                        setState(() => _railExpanded = !_railExpanded),
                  ),
                  Expanded(
                    child: Row(
                      children: [
                        _WebSidebar(
                          selectedIndex: -1,
                          onSelect: (b) => context.go(_branchRoute(b)),
                          expanded: _railExpanded,
                        ),
                        Expanded(child: widget.child),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}

/// Web-style full-width top bar: wordmark (→ home), a search field (→ search),
/// notifications, and the profile avatar (→ account).
class _WebTopbar extends ConsumerWidget {
  const _WebTopbar({required this.onHome, required this.onToggleRail});
  final VoidCallback onHome;
  final VoidCallback onToggleRail;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      height: 56,
      color: const Color(0xFF0F0F0F),
      padding: const EdgeInsets.fromLTRB(8, 0, 20, 0),
      child: Row(
        children: [
          IconButton(
            onPressed: onToggleRail,
            icon: const Icon(LucideIcons.menu),
            tooltip: 'Menu',
            color: scheme.onSurface,
          ),
          const SizedBox(width: 4),
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: onHome,
            child: const ViewrWordmark(),
          ),
          const SizedBox(width: 24),
          // Inline search with a live suggestions dropdown (React model — no page).
          Expanded(
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 672),
                child: const TopbarSearch(),
              ),
            ),
          ),
          const SizedBox(width: 16),
          // Bell → notifications dropdown (no page).
          NotificationsMenu(onOpenVideo: (id) => _openVideo(context, id)),
          const SizedBox(width: 8),
          // Avatar → account dropdown (no page).
          const AccountMenu(),
        ],
      ),
    );
  }
}

/// Persistent left sidebar (wide layouts), mirroring the web sidebar's items.
/// Each maps to a shell branch so the sidebar stays put across navigation.
class _WebSidebar extends ConsumerWidget {
  const _WebSidebar({
    required this.selectedIndex,
    required this.onSelect,
    this.expanded = true,
  });
  final int selectedIndex;
  final void Function(int branch) onSelect;
  final bool expanded;

  // (branchIndex, icon, label). Playlists points at the Library branch (its
  // playlists shelf); the others are dedicated branches.
  static const _items = [
    (0, LucideIcons.house, 'Home'),
    (1, LucideIcons.film, 'Clips'),
    (3, LucideIcons.usersRound, 'Creators'),
    (5, LucideIcons.history, 'History'),
    (6, LucideIcons.clock, 'Watch later'),
    (7, LucideIcons.thumbsUp, 'Liked videos'),
    (4, LucideIcons.listVideo, 'Playlists'),
    (2, LucideIcons.compass, 'Explore'),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    final hideShorts = ref.watch(settingsProvider.select(
        (s) => s['hideShorts'] is bool ? s['hideShorts'] as bool : false));
    final items = _items.where((it) => !(hideShorts && it.$1 == 1)).toList();
    return AnimatedContainer(
      duration: const Duration(milliseconds: 150),
      curve: Curves.easeOut,
      width: expanded ? 224 : 72,
      child: ListView(
        padding: const EdgeInsets.symmetric(vertical: 12),
        children: [
          for (final (branch, icon, label) in items)
            _WebSidebarItem(
              icon: icon,
              label: label,
              compact: !expanded,
              selected: selectedIndex == branch,
              color: scheme,
              onTap: () => onSelect(branch),
            ),
        ],
      ),
    );
  }
}

class _WebSidebarItem extends StatelessWidget {
  const _WebSidebarItem({
    required this.icon,
    required this.label,
    required this.selected,
    required this.color,
    required this.onTap,
    this.compact = false,
  });
  final IconData icon;
  final String label;
  final bool selected;
  final ColorScheme color;
  final VoidCallback onTap;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final fg = selected ? color.primary : color.onSurfaceVariant;
    // Collapsed rail: icon over a tiny label, centered — YouTube's mini nav.
    if (compact) {
      return InkWell(
        onTap: onTap,
        child: Tooltip(
          message: label,
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
            padding: const EdgeInsets.symmetric(vertical: 12),
            decoration: BoxDecoration(
              color: selected ? color.primary.withValues(alpha: 0.12) : null,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Column(
              children: [
                Icon(icon, size: 22, color: fg),
                const SizedBox(height: 4),
                Text(label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: fg, fontSize: 10)),
              ],
            ),
          ),
        ),
      );
    }
    return InkWell(
      onTap: onTap,
      child: Container(
        margin: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
        decoration: BoxDecoration(
          color: selected ? color.primary.withValues(alpha: 0.12) : null,
          borderRadius: BorderRadius.circular(10),
        ),
        child: Row(
          children: [
            Icon(icon, size: 22, color: fg),
            const SizedBox(width: 16),
            Text(label,
                style: TextStyle(
                    color: fg,
                    fontSize: 15,
                    fontWeight: selected ? FontWeight.w600 : FontWeight.w400)),
          ],
        ),
      ),
    );
  }
}

/// Bottom nav with animated line icons that "draw themselves" when a tab is
/// selected (line-md style, via [AnimatedLineIcon] over Lucide SVGs).
class _AnimatedNavBar extends ConsumerWidget {
  const _AnimatedNavBar({required this.shell});
  final StatefulNavigationShell shell;

  // (branchIndex, svg, label, durationScale) — branchIndex must match the shell
  // branch order; Library has fewer shapes so it draws sooner (bigger scale).
  static const _items = [
    (0, Lucide.home, 'Home', 0.85),
    (1, Lucide.film, 'Clips', 0.85),
    (2, Lucide.compass, 'Explore', 0.85),
    (3, Lucide.users, 'Creators', 0.85),
    (4, Lucide.list_video, 'Library', 1.2),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final scheme = Theme.of(context).colorScheme;
    // "Hide Shorts everywhere" drops the Clips tab (branch 1) from the nav.
    final hideShorts = ref.watch(settingsProvider.select(
        (s) => s['hideShorts'] is bool ? s['hideShorts'] as bool : false));
    final items =
        _items.where((it) => !(hideShorts && it.$1 == 1)).toList();
    return Material(
      color: scheme.surface,
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 62,
          child: Row(
            children: [
              for (final (branch, svg, label, scale) in items)
                Expanded(
                  child: _NavButton(
                    svg: svg,
                    label: label,
                    scale: scale,
                    selected: shell.currentIndex == branch,
                    accent: scheme.primary,
                    muted: scheme.onSurfaceVariant,
                    onTap: () => shell.goBranch(branch,
                        initialLocation: branch == shell.currentIndex),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NavButton extends StatelessWidget {
  const _NavButton({
    required this.svg,
    required this.label,
    required this.scale,
    required this.selected,
    required this.accent,
    required this.muted,
    required this.onTap,
  });
  final String svg;
  final String label;
  final double scale;
  final bool selected;
  final Color accent;
  final Color muted;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected ? accent : muted;
    return InkWell(
      onTap: onTap,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          AnimatedLineIcon(
            svg,
            // Key flips with selection so the widget remounts and replays the
            // draw animation each time this tab becomes selected.
            key: ValueKey(selected),
            size: 25,
            color: color,
            animate: selected,
            strokeWidth: 2,
            durationScale: scale,
          ),
          const SizedBox(height: 4),
          Text(label,
              style: TextStyle(
                  fontSize: 11,
                  color: color,
                  fontWeight: selected ? FontWeight.w600 : FontWeight.w400)),
        ],
      ),
    );
  }
}
