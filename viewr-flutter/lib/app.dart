import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import 'core/providers.dart';
import 'core/theme.dart';
import 'ui/nav/router.dart';

class ViewrApp extends ConsumerStatefulWidget {
  const ViewrApp({super.key});

  @override
  ConsumerState<ViewrApp> createState() => _ViewrAppState();
}

class _ViewrAppState extends ConsumerState<ViewrApp> {
  late final GoRouter _router = buildRouter();

  @override
  Widget build(BuildContext context) {
    return MaterialApp.router(
      title: 'Viewr',
      debugShowCheckedModeBanner: false,
      theme: viewrLightTheme,
      darkTheme: viewrDarkTheme,
      themeMode: ref.watch(themeModeProvider),
      routerConfig: _router,
      // Overlay a thin top loading bar while a tapped video buffers, so the
      // wait happens on the current page (YouTube-style deferred navigation).
      builder: (context, child) => Stack(
        children: [
          if (child != null) child,
          const _TopLoadingBar(),
        ],
      ),
    );
  }
}

class _TopLoadingBar extends ConsumerWidget {
  const _TopLoadingBar();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final preparing = ref.watch(videoLaunchProvider);
    if (!preparing) return const SizedBox.shrink();
    return Positioned(
      top: MediaQuery.of(context).padding.top,
      left: 0,
      right: 0,
      child: const LinearProgressIndicator(
        minHeight: 3,
        backgroundColor: Colors.transparent,
        valueColor: AlwaysStoppedAnimation(ViewrColors.accent),
      ),
    );
  }
}
