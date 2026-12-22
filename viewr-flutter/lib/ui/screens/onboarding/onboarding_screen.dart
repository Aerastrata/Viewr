import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../settings/provider_config_editor.dart';

/// First-run source setup. A short welcome, then the shared source picker (add a
/// service + instance URL, order per feature). Skippable, and re-runnable later
/// from Settings.
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key, required this.onDone});

  final VoidCallback onDone;

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _pager = PageController();
  int _page = 0;

  @override
  void dispose() {
    _pager.dispose();
    super.dispose();
  }

  Future<void> _finish() async {
    await ref.read(settingsStoreProvider).setOnboardingDone(true);
    if (mounted) widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(onPressed: _finish, child: const Text('Skip')),
            ),
            Expanded(
              child: PageView(
                controller: _pager,
                onPageChanged: (i) => setState(() => _page = i),
                physics: const NeverScrollableScrollPhysics(),
                children: [
                  _welcome(theme),
                  ProviderConfigEditor(saveLabel: 'Finish', onSaved: _finish),
                ],
              ),
            ),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (int i = 0; i < 2; i++)
                  AnimatedContainer(
                    duration: const Duration(milliseconds: 200),
                    margin: const EdgeInsets.symmetric(horizontal: 4, vertical: 8),
                    width: i == _page ? 22 : 8,
                    height: 8,
                    decoration: BoxDecoration(
                      color: i == _page ? theme.colorScheme.primary : theme.disabledColor,
                      borderRadius: BorderRadius.circular(4),
                    ),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _welcome(ThemeData theme) => SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.hub_outlined, size: 56, color: theme.colorScheme.primary),
            const SizedBox(height: 20),
            Text('Your sources, your way', style: theme.textTheme.headlineSmall),
            const SizedBox(height: 12),
            Text(
              'Viewr pulls videos from backends you choose — Piped, yt-dlp, or Invidious — and '
              'falls back automatically if one is down. Add your instances next, and set an order '
              'per feature. You can change any of it later in Settings → Sources.',
              style: theme.textTheme.bodyMedium?.copyWith(color: theme.hintColor),
            ),
            const SizedBox(height: 28),
            Center(
              child: FilledButton(
                onPressed: () => _pager.nextPage(
                    duration: const Duration(milliseconds: 250), curve: Curves.ease),
                child: const Text('Get started'),
              ),
            ),
          ],
        ),
      );
}
