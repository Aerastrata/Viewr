import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/providers.dart';
import '../../../data/models/auth.dart';
import '../../components/profile_avatar.dart';

/// All profiles on the server — the profile switcher. Tapping a profile makes it
/// active (prompting for its password if locked).
class SwitchAccountScreen extends ConsumerStatefulWidget {
  const SwitchAccountScreen({super.key});

  @override
  ConsumerState<SwitchAccountScreen> createState() => _SwitchAccountScreenState();
}

class _SwitchAccountScreenState extends ConsumerState<SwitchAccountScreen> {
  late Future<List<Profile>> _future;
  bool _switching = false;

  @override
  void initState() {
    super.initState();
    _future = ref.read(repositoryProvider).profiles();
  }

  Future<void> _switchTo(Profile p) async {
    final activeId = ref.read(settingsStoreProvider).profileId;
    if (p.id == activeId) {
      Navigator.of(context).pop();
      return;
    }
    String? password;
    if (p.locked) {
      password = await _askPassword(p.name);
      if (password == null) return; // cancelled
    }
    setState(() => _switching = true);
    String? err;
    try {
      await ref.read(repositoryProvider).switchProfile(p.id, password: password);
    } catch (e) {
      err = '$e';
    }
    if (!mounted) return;
    setState(() => _switching = false);
    if (err == null) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Switched to ${p.name}')));
      Navigator.of(context).pop();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(p.locked ? 'Wrong password or switch failed' : 'Switch failed')),
      );
    }
  }

  Future<String?> _askPassword(String name) async {
    final ctrl = TextEditingController();
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Unlock $name'),
        content: TextField(
          controller: ctrl,
          obscureText: true,
          autofocus: true,
          decoration: const InputDecoration(labelText: 'Password'),
          onSubmitted: (v) => Navigator.of(ctx).pop(v),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(ctx).pop(ctrl.text), child: const Text('Switch')),
        ],
      ),
    );
    ctrl.dispose();
    return result;
  }

  @override
  Widget build(BuildContext context) {
    final activeId = ref.watch(settingsStoreProvider).profileId;
    return Scaffold(
      appBar: AppBar(title: const Text('Switch account')),
      body: Stack(
        children: [
          FutureBuilder<List<Profile>>(
            future: _future,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text("Couldn't load profiles.\n${snap.error}", textAlign: TextAlign.center),
                  ),
                );
              }
              final list = snap.data ?? const [];
              return ListView(
                children: [
                  for (final p in list)
                    ListTile(
                      leading: ProfileAvatar(
                        avatar: p.avatar ?? '',
                        colorHex: p.accent.isNotEmpty ? p.accent : p.color,
                        name: p.name,
                        size: 40,
                      ),
                      title: Text(p.name),
                      subtitle: p.email != null && p.email!.isNotEmpty ? Text(p.email!) : null,
                      trailing: p.id == activeId
                          ? const Icon(LucideIcons.check, size: 18)
                          : (p.locked ? const Icon(LucideIcons.lock, size: 16) : null),
                      onTap: _switching ? null : () => _switchTo(p),
                    ),
                ],
              );
            },
          ),
          if (_switching)
            const Positioned.fill(
              child: ColoredBox(
                color: Color(0x66000000),
                child: Center(child: CircularProgressIndicator()),
              ),
            ),
        ],
      ),
    );
  }
}
