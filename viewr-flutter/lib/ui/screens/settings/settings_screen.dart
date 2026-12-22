import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/providers.dart';
import '../onboarding/onboarding_screen.dart';
import 'sources_screen.dart';

const _qualityOpts = [
  ('auto', 'Auto'),
  ('2160', '2160p'),
  ('1440', '1440p'),
  ('1080', '1080p'),
  ('720', '720p'),
  ('480', '480p'),
  ('360', '360p'),
];
const _speedOpts = [
  ('0.25', '0.25×'),
  ('0.5', '0.5×'),
  ('0.75', '0.75×'),
  ('1', '1×'),
  ('1.25', '1.25×'),
  ('1.5', '1.5×'),
  ('1.75', '1.75×'),
  ('2', '2×'),
];
const _startOpts = [
  ('home', 'Home'),
  ('subscriptions', 'Creators'),
  ('trending', 'Trending'),
  ('library', 'Library'),
];
const _skipOpts = [
  ('off', 'Disabled'),
  ('manual', 'Manually'),
  ('auto', 'Automatically'),
];

/// Per-profile settings, backed by the synced `/api/settings` JSON blob via
/// [settingsProvider]. Edits propagate app-wide immediately and are written back
/// whole (debounced) so web-only keys are preserved. Ported from the Kotlin
/// `SettingsScreen` / `SettingsViewModel`.
class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final blob = ref.watch(settingsProvider);
    final s = ref.read(settingsProvider.notifier);
    void set(String k, Object v) => s.set(k, v);
    bool _bool(String k, bool d) => s.boolOr(k, d);
    String _str(String k, String d) => s.strOr(k, d);
    int _int(String k, int d) => s.intOr(k, d);
    // ignore: unused_local_variable
    final _ = blob; // watched above to rebuild on change

    return Scaffold(
      appBar: AppBar(title: const Text('Settings')),
      body: ListView(
              padding: const EdgeInsets.only(bottom: 24),
              children: [
                const _SectionHeader('Playback'),
                _Toggle('Autoplay next video',
                    'Play the next suggestion when a video ends.',
                    _bool('autoplayNext', true),
                    (v) => set('autoplayNext', v)),
                _Select('Default quality', _qualityOpts,
                    _str('defaultQuality', 'auto'),
                    (v) => set('defaultQuality', v)),
                _Select('Default speed', _speedOpts, _str('defaultSpeed', '1'),
                    (v) => set('defaultSpeed', v)),
                _Toggle('Auto-display captions',
                    'Turn subtitles on by default when available.',
                    _bool('autoCaptions', false),
                    (v) => set('autoCaptions', v)),
                _Toggle('Audio only', 'Skip video and stream audio only.',
                    _bool('audioOnly', false), (v) => set('audioOnly', v)),
                _Toggle('Loop video',
                    'Restart the video automatically when it ends.',
                    _bool('loopVideo', false), (v) => set('loopVideo', v)),
                _Stepper('Buffering goal', 'Seconds of video to buffer ahead.',
                    _int('bufferingGoal', 10), 1, 60, 's',
                    (v) => set('bufferingGoal', v)),
                const _SectionDivider(),
                const _SectionHeader('Content & feed'),
                _Select('Start page', _startOpts, _str('startPage', 'home'),
                    (v) => set('startPage', v)),
                _Toggle('Hide Shorts everywhere',
                    'Keep short-form clips out of every surface.',
                    _bool('hideShorts', true), (v) => set('hideShorts', v)),
                _Toggle('English results only',
                    'Filter out non-English videos.',
                    _bool('englishOnly', true), (v) => set('englishOnly', v)),
                const _SectionDivider(),
                const _SectionHeader('Sources'),
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 20),
                  title: const Text('Video sources & fallback'),
                  subtitle: const Text(
                      'Choose Piped / yt-dlp / Invidious per feature.'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(builder: (_) => const SourcesScreen()),
                  ),
                ),
                ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 20),
                  title: const Text('Run setup wizard'),
                  subtitle: const Text('Re-run the guided source setup.'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) =>
                          OnboardingScreen(onDone: () => Navigator.of(context).pop()),
                    ),
                  ),
                ),
                const _SectionDivider(),
                const _SectionHeader('Privacy'),
                _Toggle('Store watch history', null,
                    _bool('storeWatchHistory', true),
                    (v) => set('storeWatchHistory', v)),
                _Toggle('Store search history', null,
                    _bool('storeSearchHistory', false),
                    (v) => set('storeSearchHistory', v)),
                _Toggle('Show search suggestions', null,
                    _bool('searchSuggestions', true),
                    (v) => set('searchSuggestions', v)),
                const _SectionDivider(),
                const _SectionHeader('SponsorBlock'),
                _Toggle('Enable SponsorBlock',
                    'Skip sponsor and self-promo segments.',
                    _bool('sponsorblock', true), (v) => set('sponsorblock', v)),
                if (_bool('sponsorblock', true)) ...[
                  _Select('Skip sponsors', _skipOpts,
                      _str('skipSponsors', 'auto'),
                      (v) => set('skipSponsors', v)),
                  _Select('Skip self-promotion', _skipOpts,
                      _str('skipSelfPromo', 'auto'),
                      (v) => set('skipSelfPromo', v)),
                  _Select('Skip interaction reminders', _skipOpts,
                      _str('skipInteraction', 'auto'),
                      (v) => set('skipInteraction', v)),
                ],
              ],
            ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader(this.title);
  final String title;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
        child: Text(title.toUpperCase(),
            style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                letterSpacing: 0.5,
                color: Theme.of(context).colorScheme.onSurfaceVariant)),
      );
}

class _SectionDivider extends StatelessWidget {
  const _SectionDivider();
  @override
  Widget build(BuildContext context) =>
      const Divider(color: Color(0xFF272727), height: 17, thickness: 1);
}

class _Toggle extends StatelessWidget {
  const _Toggle(this.label, this.hint, this.value, this.onChanged);
  final String label;
  final String? hint;
  final bool value;
  final ValueChanged<bool> onChanged;
  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: () => onChanged(!value),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        child: Row(
          children: [
            Expanded(child: _LabelHint(label: label, hint: hint)),
            Switch(
              value: value,
              onChanged: onChanged,
              activeTrackColor: const Color(0xFF3B82F6),
            ),
          ],
        ),
      ),
    );
  }
}

class _Select extends StatelessWidget {
  const _Select(this.label, this.options, this.value, this.onChanged);
  final String label;
  final List<(String, String)> options;
  final String value;
  final ValueChanged<String> onChanged;
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    final current =
        options.firstWhere((o) => o.$1 == value, orElse: () => (value, value)).$2;
    return PopupMenuButton<String>(
      onSelected: onChanged,
      itemBuilder: (context) => [
        for (final (v, lbl) in options)
          PopupMenuItem(value: v, child: Text(lbl)),
      ],
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
        child: Row(
          children: [
            Expanded(
                child: Text(label, style: const TextStyle(fontSize: 16))),
            Text(current, style: TextStyle(fontSize: 14, color: muted)),
            Icon(LucideIcons.chevronDown, size: 18, color: muted),
          ],
        ),
      ),
    );
  }
}

class _Stepper extends StatelessWidget {
  const _Stepper(this.label, this.hint, this.value, this.min, this.max,
      this.suffix, this.onChanged);
  final String label;
  final String? hint;
  final int value;
  final int min;
  final int max;
  final String suffix;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      child: Row(
        children: [
          Expanded(child: _LabelHint(label: label, hint: hint)),
          _StepBtn('−', value > min ? () => onChanged(value - 1) : null),
          SizedBox(
            width: 44,
            child: Text('$value$suffix',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14)),
          ),
          _StepBtn('+', value < max ? () => onChanged(value + 1) : null),
        ],
      ),
    );
  }
}

class _StepBtn extends StatelessWidget {
  const _StepBtn(this.label, this.onTap);
  final String label;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) {
    final color = onTap == null
        ? Theme.of(context).disabledColor
        : Theme.of(context).colorScheme.onSurface;
    return InkResponse(
      onTap: onTap,
      radius: 22,
      child: SizedBox(
        width: 32,
        height: 32,
        child: Center(
          child: Text(label,
              style: TextStyle(
                  fontSize: 20, fontWeight: FontWeight.w500, color: color)),
        ),
      ),
    );
  }
}

class _LabelHint extends StatelessWidget {
  const _LabelHint({required this.label, this.hint});
  final String label;
  final String? hint;
  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label, style: const TextStyle(fontSize: 16)),
        if (hint != null)
          Padding(
            padding: const EdgeInsets.only(top: 2, right: 12),
            child: Text(hint!,
                style: TextStyle(
                    fontSize: 12,
                    color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ),
      ],
    );
  }
}
