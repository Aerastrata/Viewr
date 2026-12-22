import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../../core/providers.dart';
import '../../components/profile_avatar.dart';
import '../data/your_data_screen.dart';
import '../settings/settings_screen.dart';
import 'account_editor_screen.dart';
import 'switch_account_screen.dart';

/// Account + settings: the active profile, profile switching, and sign-out.
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key, required this.onLoggedOut});
  final VoidCallback onLoggedOut;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final settings = ref.watch(settingsStoreProvider);
    final name = settings.profileName.isEmpty ? 'Signed in' : settings.profileName;

    return Scaffold(
      appBar: AppBar(title: const Text('Account')),
      body: ListView(
        children: [
          Padding(
            padding: const EdgeInsets.all(20),
            child: Row(
              children: [
                ProfileAvatar(
                  avatar: settings.profileAvatar,
                  colorHex: settings.profileColor,
                  name: name,
                  size: 64,
                ),
                const SizedBox(width: 16),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name,
                          style: const TextStyle(
                              fontSize: 18, fontWeight: FontWeight.bold)),
                      if (settings.email.isNotEmpty)
                        Text(settings.email,
                            style: const TextStyle(
                                color: Color(0xFFAAAAAA), fontSize: 13)),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const Divider(height: 1),
          _tile(
              LucideIcons.userRound,
              'Viewr Account',
              () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => const AccountEditorScreen())),
              chevron: true),
          _tile(
              LucideIcons.usersRound,
              'Switch account',
              () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => const SwitchAccountScreen())),
              chevron: true),
          _tile(LucideIcons.logOut, 'Sign out', () async {
            await ref.read(repositoryProvider).logout();
            await ref.read(settingsStoreProvider).clearToken();
            onLoggedOut();
          }),
          const Divider(height: 1),
          _tile(
              LucideIcons.database,
              'Your data in Viewr',
              () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => const YourDataScreen())),
              chevron: true),
          _tile(LucideIcons.palette, 'Appearance: Device theme',
              () => _snack(context, 'Theme options coming soon'),
              chevron: true),
          _tile(LucideIcons.languages, 'Display language: English',
              () => _snack(context, 'Language options coming soon'),
              chevron: true),
          _tile(LucideIcons.globe, 'Location: United States',
              () => _snack(context, 'Region options coming soon'),
              chevron: true),
          const Divider(height: 1),
          _tile(
              LucideIcons.settings,
              'Settings',
              () => Navigator.of(context).push(MaterialPageRoute(
                  builder: (_) => const SettingsScreen()))),
          const Divider(height: 1),
          _tile(
              LucideIcons.info,
              'About',
              () => showAboutDialog(
                    context: context,
                    applicationName: 'Viewr',
                    applicationVersion: '1.0',
                    applicationLegalese: 'A private, self-hosted video client.',
                  ),
              chevron: true),
          const SizedBox(height: 24),
        ],
      ),
    );
  }

  Widget _tile(IconData icon, String label, VoidCallback onTap,
          {Color? color, bool chevron = false}) =>
      ListTile(
        leading: Icon(icon, color: color),
        title: Text(label, style: TextStyle(color: color)),
        trailing: chevron
            ? const Icon(LucideIcons.chevronRight, size: 18)
            : null,
        onTap: onTap,
      );

  void _snack(BuildContext context, String msg) =>
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(msg)));
}
