import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/providers.dart';
import '../../../core/theme.dart';
import '../../../data/models/taste.dart';
import '../../components/states.dart';

final _tasteProvider = FutureProvider.autoDispose<TasteData>(
    (ref) => ref.read(repositoryProvider).taste());

/// "Your data in Viewr": everything the rec engine has inferred about this
/// profile's taste — weighted tags, interest clusters, and top creators. Read
/// from the server (`/api/taste`); never leaves it. Mirrors the web `/data` page.
class YourDataScreen extends ConsumerWidget {
  const YourDataScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(_tasteProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Your data in Viewr')),
      body: async.when(
        loading: () => const LoadingBox(),
        error: (e, _) => ErrorBox(
          message: e.toString().replaceFirst('Exception: ', ''),
          onRetry: () => ref.invalidate(_tasteProvider),
        ),
        data: (d) => (!d.enabled || d.tags.isEmpty)
            ? const EmptyBox(
                message:
                    'Nothing here yet — watch a few videos and the engine will start learning your taste.')
            : _Body(data: d),
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({required this.data});
  final TasteData data;
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    final maxCount =
        data.tags.isEmpty ? 1 : data.tags.map((t) => t.count).reduce((a, b) => a > b ? a : b);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      children: [
        Text(
          'Everything the recommendation engine has worked out about your taste, '
          'in plain tags. Built only from what you watch on this profile, and it '
          'never leaves your server.',
          style: TextStyle(fontSize: 13, color: muted, height: 1.35),
        ),
        const SizedBox(height: 20),
        Row(
          crossAxisAlignment: CrossAxisAlignment.baseline,
          textBaseline: TextBaseline.alphabetic,
          children: [
            const Expanded(
              child: Text('What the engine thinks you like',
                  style:
                      TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
            ),
            Text('from ${data.tagged} of ${data.videos} watched',
                style: TextStyle(fontSize: 11, color: muted)),
          ],
        ),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final t in data.tags)
              _TagChip(label: t.tag, weight: t.weight),
          ],
        ),
        const SizedBox(height: 16),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          decoration: BoxDecoration(
            color: const Color(0xFF1A1A1A),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Column(
            children: [
              for (final t in data.tags)
                _TagBar(tag: t, maxCount: maxCount),
            ],
          ),
        ),
        if (data.interests.isNotEmpty) ...[
          const SizedBox(height: 28),
          const Text('Your interest clusters',
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
          const SizedBox(height: 6),
          Text(
            'The engine groups what you watch into separate tastes and recommends '
            'within each, so unrelated interests don’t blur together. Tap one '
            'to see what’s inside.',
            style: TextStyle(fontSize: 13, color: muted, height: 1.35),
          ),
          const SizedBox(height: 12),
          for (final c in data.interests) _ClusterTile(cluster: c),
        ],
        if (data.creators.isNotEmpty) ...[
          const SizedBox(height: 28),
          const Text('Top creators',
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.bold)),
          const SizedBox(height: 12),
          for (final c in data.creators) _CreatorRow(creator: c),
        ],
      ],
    );
  }
}

class _TagChip extends StatelessWidget {
  const _TagChip({required this.label, required this.weight});
  final String label;
  final double weight;
  @override
  Widget build(BuildContext context) {
    // Heavier tags read bolder/larger, like the web page's weighted cloud.
    final scale = 13.0 + weight * 7.0;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
      decoration: BoxDecoration(
        color: const Color(0xFF272727),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label[0].toUpperCase() + label.substring(1),
        style: TextStyle(
            fontSize: scale,
            fontWeight: weight > 0.5 ? FontWeight.bold : FontWeight.w500),
      ),
    );
  }
}

class _TagBar extends StatelessWidget {
  const _TagBar({required this.tag, required this.maxCount});
  final TasteTag tag;
  final int maxCount;
  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        children: [
          SizedBox(
            width: 90,
            child: Text(tag.tag[0].toUpperCase() + tag.tag.substring(1),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 13)),
          ),
          Expanded(
            child: ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: maxCount == 0 ? 0 : tag.count / maxCount,
                minHeight: 8,
                backgroundColor: const Color(0xFF333333),
                valueColor:
                    const AlwaysStoppedAnimation(ViewrColors.accent),
              ),
            ),
          ),
          SizedBox(
            width: 34,
            child: Text('${tag.count}',
                textAlign: TextAlign.right,
                style: const TextStyle(fontSize: 13)),
          ),
        ],
      ),
    );
  }
}

class _ClusterTile extends StatelessWidget {
  const _ClusterTile({required this.cluster});
  final InterestCluster cluster;
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    final pct = (cluster.weight * 100).round();
    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      color: const Color(0xFF1A1A1A),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      child: Theme(
        data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          shape: const Border(),
          title: Row(
            children: [
              Expanded(
                child: Text(
                    cluster.label.isEmpty
                        ? 'Mixed interest'
                        : cluster.label[0].toUpperCase() +
                            cluster.label.substring(1),
                    style: const TextStyle(
                        fontSize: 15, fontWeight: FontWeight.w600)),
              ),
              Text('${cluster.size} videos',
                  style: TextStyle(fontSize: 12, color: muted)),
              const SizedBox(width: 12),
              SizedBox(
                width: 60,
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: cluster.weight,
                    minHeight: 6,
                    backgroundColor: const Color(0xFF333333),
                    valueColor:
                        const AlwaysStoppedAnimation(ViewrColors.accent),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Text('$pct%', style: TextStyle(fontSize: 12, color: muted)),
            ],
          ),
          childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
          children: [
            if (cluster.tags.isNotEmpty)
              _chips('Tags', cluster.tags.map((t) => t.name)),
            if (cluster.channels.isNotEmpty)
              _chips('Channels', cluster.channels.map((c) => c.name)),
            for (final v in cluster.videos.take(6))
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(
                  children: [
                    Icon(LucideIcons.play, size: 13, color: muted),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(v.title,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 13)),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _chips(String label, Iterable<String> values) => Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Align(
          alignment: Alignment.centerLeft,
          child: Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final v in values)
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: const Color(0xFF272727),
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: Text(v, style: const TextStyle(fontSize: 12)),
                ),
            ],
          ),
        ),
      );
}

class _CreatorRow extends StatelessWidget {
  const _CreatorRow({required this.creator});
  final TasteCreator creator;
  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        children: [
          Expanded(
            child: Text(creator.channel,
                maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
          Text('${creator.count} watched',
              style: TextStyle(fontSize: 12, color: muted)),
          const SizedBox(width: 12),
          if (creator.subscribed)
            Icon(LucideIcons.check, size: 16, color: muted),
        ],
      ),
    );
  }
}
