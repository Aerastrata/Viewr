import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../core/providers.dart';
import '../../../data/models/auth.dart';
import '../../components/profile_avatar.dart';

/// Server-wired profile editor (mirrors the web Viewr Account page). Saves via
/// PATCH /api/profiles/:id, so name/email/colour/password changes sync to every
/// instance — web and mobile — not just this device.
class AccountEditorScreen extends ConsumerStatefulWidget {
  const AccountEditorScreen({super.key});

  @override
  ConsumerState<AccountEditorScreen> createState() => _AccountEditorScreenState();
}

// The avatar/accent swatches offered (matches the web palette).
const _palette = <String>[
  '#3B82F6', '#EF4444', '#22C55E', '#F59E0B',
  '#A855F7', '#14B8A6', '#EC4899', '#64748B',
];

class _AccountEditorScreenState extends ConsumerState<AccountEditorScreen> {
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  String _color = '#3B82F6';
  String _avatarValue = ''; // data URL, http/relative URL, or '' (none)
  bool _avatarDirty = false;
  bool _removePassword = false;
  bool _showPassword = false;
  bool _loading = true;
  bool _saving = false;
  bool _locked = false;
  String _profileId = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final settings = ref.read(settingsStoreProvider);
    _profileId = settings.profileId;
    final p = _profileId.isEmpty ? null : await ref.read(repositoryProvider).profile(_profileId);
    if (p != null) {
      _name.text = p.name;
      _email.text = p.email ?? '';
      _color = p.accent.isNotEmpty ? p.accent : p.color;
      _avatarValue = p.avatar ?? '';
      _locked = p.locked;
    } else {
      // Fall back to cached values so the editor still populates.
      _name.text = settings.profileName;
      _email.text = settings.email;
      _color = settings.profileColor;
      _avatarValue = settings.profileAvatar;
    }
    if (_color.isEmpty) _color = '#3B82F6';
    if (mounted) setState(() => _loading = false);
  }

  Future<void> _pickImage() async {
    try {
      final file = await ImagePicker().pickImage(
        source: ImageSource.gallery,
        maxWidth: 512,
        maxHeight: 512,
        imageQuality: 80,
      );
      if (file == null) return;
      final bytes = await file.readAsBytes();
      setState(() {
        _avatarValue = 'data:image/jpeg;base64,${base64Encode(bytes)}';
        _avatarDirty = true;
      });
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Could not pick image: $e')));
      }
    }
  }

  void _removePicture() => setState(() {
        _avatarValue = '';
        _avatarDirty = true;
      });

  Future<void> _save() async {
    setState(() => _saving = true);
    final pwd = _password.text;
    final body = UpdateProfileBody(
      name: _name.text.trim().isEmpty ? null : _name.text.trim(),
      email: _email.text.trim(),
      color: _color,
      accent: _color,
      // Only send avatar when changed: '' removes it, a data URL sets it.
      avatar: _avatarDirty ? _avatarValue : null,
      password: pwd.isNotEmpty ? pwd : null,
      clearPassword: _removePassword ? true : null,
    );
    String? err;
    try {
      await ref.read(repositoryProvider).updateProfile(_profileId, body);
    } catch (e) {
      err = '$e';
    }
    if (!mounted) return;
    setState(() => _saving = false);
    if (err == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Saved — changes apply everywhere')),
      );
      Navigator.of(context).pop();
    } else {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Save failed: $err')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Viewr Account'),
        actions: [
          if (!_loading)
            _saving
                ? const Padding(
                    padding: EdgeInsets.all(16),
                    child: SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                  )
                : TextButton(onPressed: _save, child: const Text('Save')),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
              children: [
                Text("Manage this profile's picture, name, and security.",
                    style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
                const SizedBox(height: 20),
                Center(
                  child: Column(
                    children: [
                      ProfileAvatar(
                        avatar: _avatarValue,
                        colorHex: _color,
                        name: _name.text,
                        size: 96,
                      ),
                      const SizedBox(height: 12),
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          OutlinedButton.icon(
                            onPressed: _pickImage,
                            icon: const Icon(Icons.upload, size: 18),
                            label: const Text('Upload picture'),
                          ),
                          if (_avatarValue.isNotEmpty) ...[
                            const SizedBox(width: 8),
                            TextButton(onPressed: _removePicture, child: const Text('Remove')),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 24),
                _label('Display name'),
                TextField(
                  controller: _name,
                  decoration: const InputDecoration(border: OutlineInputBorder(), isDense: true),
                ),
                const SizedBox(height: 16),
                _label('Email'),
                TextField(
                  controller: _email,
                  keyboardType: TextInputType.emailAddress,
                  autocorrect: false,
                  decoration: const InputDecoration(border: OutlineInputBorder(), isDense: true),
                ),
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text('Your sign-in identifier.',
                      style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
                ),
                const SizedBox(height: 20),
                _label('Profile color'),
                Wrap(
                  spacing: 12,
                  runSpacing: 12,
                  children: [
                    for (final c in _palette) _swatch(c, theme),
                  ],
                ),
                Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text('Used for the avatar when no picture is set.',
                      style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
                ),
                const SizedBox(height: 28),
                Text('SECURITY',
                    style: theme.textTheme.labelMedium?.copyWith(letterSpacing: 1, color: theme.hintColor)),
                const SizedBox(height: 8),
                if (_locked)
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    value: _removePassword,
                    onChanged: (v) => setState(() => _removePassword = v ?? false),
                    title: const Text('Remove password protection'),
                  ),
                _label('New password'),
                TextField(
                  controller: _password,
                  obscureText: !_showPassword,
                  enabled: !_removePassword,
                  decoration: InputDecoration(
                    border: const OutlineInputBorder(),
                    isDense: true,
                    suffixIcon: IconButton(
                      icon: Icon(
                          _showPassword ? Icons.visibility_off : Icons.visibility,
                          size: 20),
                      onPressed: () =>
                          setState(() => _showPassword = !_showPassword),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text('Locks this profile — required to switch into it.',
                      style: theme.textTheme.bodySmall?.copyWith(color: theme.hintColor)),
                ),
              ],
            ),
    );
  }

  Widget _swatch(String hex, ThemeData theme) {
    final c = parseHexColor(hex) ?? theme.colorScheme.primary;
    final selected = hex.toUpperCase() == _color.toUpperCase();
    return GestureDetector(
      onTap: () => setState(() => _color = hex),
      child: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(
          color: c,
          shape: BoxShape.circle,
          border: selected ? Border.all(color: theme.colorScheme.onSurface, width: 3) : null,
        ),
      ),
    );
  }

  Widget _label(String text) => Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: Text(text, style: const TextStyle(fontWeight: FontWeight.w600)),
      );
}
