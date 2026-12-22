import 'package:flutter/material.dart';

import '../components/viewr_header.dart';

/// Temporary stand-in for tabs not yet ported from Kotlin (Clips, Explore,
/// Creators, Library). Keeps the shell navigable during the migration.
class PlaceholderScreen extends StatelessWidget {
  const PlaceholderScreen({super.key, required this.title, this.icon});
  final String title;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final muted = Theme.of(context).colorScheme.onSurfaceVariant;
    return Column(
      children: [
        const ViewrHeader(),
        Expanded(
          child: Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(icon ?? Icons.construction, size: 40, color: muted),
                const SizedBox(height: 12),
                Text('$title — coming soon',
                    style: TextStyle(color: muted, fontSize: 15)),
                const SizedBox(height: 4),
                Text('Not yet ported from the Kotlin app',
                    style: TextStyle(color: muted, fontSize: 12)),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
