import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/theme.dart';

const _muted = Color(0xFFAAAAAA);
const _pillBg = Color(0xFF272727);

/// Subscribe / Subscribed pill shared by the watch page and channel page. When
/// subscribed it opens the notification-level dropdown (All / Personalised /
/// None / Unsubscribe) with bell-variant icons + a check on the active level.
class SubscribeButton extends StatelessWidget {
  const SubscribeButton({
    super.key,
    required this.subscribed,
    required this.notifyLevel,
    required this.onSubscribe,
    required this.onSetNotifyLevel,
    required this.onUnsubscribe,
  });

  final bool subscribed;
  final String notifyLevel;
  final VoidCallback onSubscribe;
  final void Function(String) onSetNotifyLevel;
  final VoidCallback onUnsubscribe;

  @override
  Widget build(BuildContext context) {
    if (!subscribed) {
      return FilledButton(
        onPressed: onSubscribe,
        style: FilledButton.styleFrom(
          backgroundColor: ViewrColors.accent,
          minimumSize: const Size(0, 46),
          shape: const StadiumBorder(),
          padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 12),
        ),
        child: const Text('Subscribe'),
      );
    }
    return PopupMenuButton<String>(
      onSelected: (v) => v == 'unsub' ? onUnsubscribe() : onSetNotifyLevel(v),
      offset: const Offset(0, 52),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      itemBuilder: (_) => [
        _item('All', 'all', LucideIcons.bellRing),
        _item('Personalised', 'personalized', LucideIcons.bell),
        _item('None', 'none', LucideIcons.bellOff),
        const PopupMenuItem(
          value: 'unsub',
          child: Row(children: [
            Icon(LucideIcons.trash2, size: 18, color: _muted),
            SizedBox(width: 12),
            Text('Unsubscribe', style: TextStyle(color: _muted)),
          ]),
        ),
      ],
      child: Container(
        height: 46,
        padding: const EdgeInsets.symmetric(horizontal: 16),
        decoration: BoxDecoration(
            color: _pillBg, borderRadius: BorderRadius.circular(23)),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
                notifyLevel == 'none' ? LucideIcons.bellOff : LucideIcons.bell,
                size: 18),
            const SizedBox(width: 6),
            const Text('Subscribed'),
            const Icon(LucideIcons.chevronDown, size: 18),
          ],
        ),
      ),
    );
  }

  PopupMenuItem<String> _item(String label, String level, IconData icon) {
    final selected = notifyLevel == level;
    final color = selected ? const Color(0xFFF1F1F1) : _muted;
    return PopupMenuItem(
      value: level,
      child: Row(children: [
        Icon(icon, size: 18, color: color),
        const SizedBox(width: 12),
        Expanded(child: Text(label, style: TextStyle(color: color))),
        if (selected)
          const Icon(LucideIcons.check, size: 18, color: Color(0xFFF1F1F1)),
      ]),
    );
  }
}
