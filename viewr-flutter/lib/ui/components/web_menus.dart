import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../../core/providers.dart';
import '../../data/models/auth.dart';
import '../../data/ui_video.dart';
import '../nav/routes.dart';
import '../screens/account/account_editor_screen.dart';
import '../screens/data/your_data_screen.dart';
import '../screens/settings/settings_screen.dart';
import 'profile_avatar.dart';
import 'ringing_bell.dart';

const _muted = Color(0xFFAAAAAA);
const _inputBg = Color(0xFF121212);
const _hoverBg = Color(0xFF272727);
const _border = Color(0xFF3F3F3F);
const _cardBg = Color(0xFF212121);
const _accent = Color(0xFF3B82F6);

// ── Inline search field with a suggestions dropdown (React's Topbar SearchBar) ──
class TopbarSearch extends ConsumerStatefulWidget {
  const TopbarSearch({super.key});
  @override
  ConsumerState<TopbarSearch> createState() => _TopbarSearchState();
}

class _TopbarSearchState extends ConsumerState<TopbarSearch> {
  final _controller = TextEditingController();
  final _focus = FocusNode();
  final _link = LayerLink();
  final _overlayController = OverlayPortalController();
  List<String> _options = const [];
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onChanged(String value) {
    _debounce?.cancel();
    final q = value.trim();
    if (q.isEmpty) {
      setState(() => _options = const []);
      _overlayController.hide();
      return;
    }
    _debounce = Timer(const Duration(milliseconds: 180), () async {
      try {
        final s = await ref.read(repositoryProvider).suggestions(q);
        if (!mounted || _controller.text.trim() != q) return;
        setState(() => _options = s);
        if (s.isNotEmpty && _focus.hasFocus) {
          _overlayController.show();
        } else {
          _overlayController.hide();
        }
      } catch (_) {}
    });
  }

  void _submit(String query) {
    final q = query.trim();
    if (q.isEmpty) return;
    _overlayController.hide();
    _focus.unfocus();
    _controller.text = q;
    context.push('${Routes.search}?q=${Uri.encodeQueryComponent(q)}');
  }

  @override
  Widget build(BuildContext context) {
    return OverlayPortal(
      controller: _overlayController,
      overlayChildBuilder: (context) {
        return CompositedTransformFollower(
          link: _link,
          targetAnchor: Alignment.bottomLeft,
          followerAnchor: Alignment.topLeft,
          offset: const Offset(0, 6),
          child: Align(
            alignment: Alignment.topLeft,
            child: TapRegion(
              onTapOutside: (_) => _overlayController.hide(),
              child: Material(
                color: _cardBg,
                elevation: 8,
                borderRadius: BorderRadius.circular(12),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 560, maxHeight: 360),
                  child: SizedBox(
                    width: 560,
                    child: ListView(
                      padding: const EdgeInsets.symmetric(vertical: 6),
                      shrinkWrap: true,
                      children: [
                        for (final s in _options)
                          InkWell(
                            onTap: () => _submit(s),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 16, vertical: 8),
                              child: Row(
                                children: [
                                  const Icon(LucideIcons.search,
                                      size: 16, color: _muted),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Text(s,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis),
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
      child: CompositedTransformTarget(
        link: _link,
        child: Row(
          children: [
            Expanded(
              child: Container(
                height: 40,
                padding: const EdgeInsets.only(left: 16),
                decoration: const BoxDecoration(
                  color: _inputBg,
                  borderRadius: BorderRadius.horizontal(left: Radius.circular(24)),
                  border: Border.fromBorderSide(BorderSide(color: _border)),
                ),
                alignment: Alignment.centerLeft,
                child: TextField(
                  controller: _controller,
                  focusNode: _focus,
                  onChanged: _onChanged,
                  onSubmitted: _submit,
                  textInputAction: TextInputAction.search,
                  onTap: () {
                    if (_options.isNotEmpty) _overlayController.show();
                  },
                  decoration: const InputDecoration(
                    isDense: true,
                    border: InputBorder.none,
                    hintText: 'Search',
                    hintStyle: TextStyle(color: _muted),
                  ),
                ),
              ),
            ),
            InkWell(
              borderRadius:
                  const BorderRadius.horizontal(right: Radius.circular(24)),
              onTap: () => _submit(_controller.text),
              child: Container(
                height: 40,
                width: 64,
                alignment: Alignment.center,
                decoration: const BoxDecoration(
                  color: _hoverBg,
                  borderRadius:
                      BorderRadius.horizontal(right: Radius.circular(24)),
                  border: Border(
                    top: BorderSide(color: _border),
                    right: BorderSide(color: _border),
                    bottom: BorderSide(color: _border),
                  ),
                ),
                child: const Icon(LucideIcons.search,
                    size: 18, color: Color(0xFFF1F1F1)),
              ),
            ),
            const SizedBox(width: 12),
            InkWell(
              customBorder: const CircleBorder(),
              onTap: () => context.push(Routes.search),
              child: Container(
                height: 40,
                width: 40,
                alignment: Alignment.center,
                decoration:
                    const BoxDecoration(color: _hoverBg, shape: BoxShape.circle),
                child: const Icon(LucideIcons.mic,
                    size: 20, color: Color(0xFFF1F1F1)),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Notifications dropdown (bell → panel of recent uploads) ───────────────────
class NotificationsMenu extends ConsumerStatefulWidget {
  const NotificationsMenu({super.key, required this.onOpenVideo});
  final void Function(String) onOpenVideo;
  @override
  ConsumerState<NotificationsMenu> createState() => _NotificationsMenuState();
}

class _NotificationsMenuState extends ConsumerState<NotificationsMenu> {
  bool _loading = false;

  Future<void> _open() async {
    if (_loading) return;
    setState(() => _loading = true);
    List<UiVideo> videos = const [];
    try {
      final (v, _) = await ref.read(repositoryProvider).notifications();
      videos = v;
      ref.read(repositoryProvider).markNotificationsSeen();
    } catch (_) {}
    if (!mounted) return;
    setState(() => _loading = false);
    final box = context.findRenderObject() as RenderBox?;
    final overlay =
        Overlay.of(context).context.findRenderObject() as RenderBox?;
    if (box == null || overlay == null) return;
    final origin = box.localToGlobal(Offset.zero, ancestor: overlay);
    final pos = RelativeRect.fromLTRB(
      origin.dx + box.size.width - 400,
      origin.dy + box.size.height + 6,
      overlay.size.width - origin.dx - box.size.width,
      0,
    );
    final selected = await showMenu<String>(
      context: context,
      position: pos,
      color: _cardBg,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      constraints: const BoxConstraints(minWidth: 400, maxWidth: 400),
      items: [
        const PopupMenuItem<String>(
          enabled: false,
          child: Text('Notifications',
              style: TextStyle(fontWeight: FontWeight.bold, fontSize: 15)),
        ),
        if (videos.isEmpty)
          const PopupMenuItem<String>(
            enabled: false,
            child: Text('Nothing new from your subscriptions.',
                style: TextStyle(color: _muted, fontSize: 13)),
          )
        else
          for (final v in videos.take(20))
            PopupMenuItem<String>(value: v.videoId, child: _NotifRow(v)),
      ],
    );
    if (selected != null) widget.onOpenVideo(selected);
  }

  @override
  Widget build(BuildContext context) {
    return RingingBell(
      icon: LucideIcons.bell,
      onTap: _open,
      tooltip: 'Notifications',
    );
  }
}

class _NotifRow extends StatelessWidget {
  const _NotifRow(this.v);
  final UiVideo v;
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 360,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(8),
            child: SizedBox(
              width: 100,
              height: 56,
              child: v.thumbnailUrl.isEmpty
                  ? const ColoredBox(color: Color(0xFF1A1A1A))
                  : CachedNetworkImage(
                      imageUrl: v.thumbnailUrl,
                      fit: BoxFit.cover,
                      memCacheWidth: 320),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(v.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 13, height: 1.2)),
                if (v.meta.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(v.author.isNotEmpty ? v.author : v.meta,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, color: _muted)),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ── Account dropdown (avatar → menu, React's AccountMenu) ─────────────────────
// Which panel the dropdown is showing. Mirrors the web AccountMenu's `view`
// state so the middle-section items open inline sub-panels instead of pages.
enum _AcctView { main, switchAcct, create, appearance, language, location, about }

const _themeOpts = <(String, String, IconData, String)>[
  ('system', 'Device theme', LucideIcons.monitor, 'Follow your system setting.'),
  ('dark', 'Dark', LucideIcons.moon, 'Always use the dark theme.'),
  ('light', 'Light', LucideIcons.sun, 'Always use the light theme.'),
];

const _regionOpts = <(String, String)>[
  ('US', 'United States'), ('GB', 'United Kingdom'), ('CA', 'Canada'),
  ('AU', 'Australia'), ('DE', 'Germany'), ('FR', 'France'),
  ('JP', 'Japan'), ('IN', 'India'), ('BR', 'Brazil'),
];

class AccountMenu extends ConsumerStatefulWidget {
  const AccountMenu({super.key});
  @override
  ConsumerState<AccountMenu> createState() => _AccountMenuState();
}

class _AccountMenuState extends ConsumerState<AccountMenu> {
  final _overlay = OverlayPortalController();
  final _link = LayerLink();
  final _groupId = Object();

  _AcctView _view = _AcctView.main;
  List<Profile> _profiles = const [];
  Profile? _lockTarget;
  bool _busy = false;

  final _pwd = TextEditingController();
  bool _pwdError = false;

  final _newName = TextEditingController();
  final _newEmail = TextEditingController();
  final _newPwd = TextEditingController();
  String? _createError;

  @override
  void dispose() {
    _pwd.dispose();
    _newName.dispose();
    _newEmail.dispose();
    _newPwd.dispose();
    super.dispose();
  }

  String get _activeId => ref.read(settingsStoreProvider).profileId;

  void _open() {
    setState(() => _view = _AcctView.main);
    _overlay.show();
    // Refresh the profile list in the background for the switcher.
    ref.read(repositoryProvider).profiles().then((p) {
      if (mounted) setState(() => _profiles = p);
    });
  }

  void _close() {
    _overlay.hide();
    setState(() {
      _view = _AcctView.main;
      _lockTarget = null;
      _pwd.clear();
      _pwdError = false;
      _newName.clear();
      _newEmail.clear();
      _newPwd.clear();
      _createError = null;
    });
  }

  void _toggle() => _overlay.isShowing ? _close() : _open();

  Future<void> _signOut() async {
    await ref.read(repositoryProvider).logout();
    await ref.read(settingsStoreProvider).clearToken();
    if (mounted) context.go(Routes.login);
  }

  void _pushPage(Widget page) {
    _close();
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
  }

  // Make [profileId] active (re-loading the feed under the new profile) and
  // refresh the corner avatar + server settings blob.
  Future<void> _commitSwitch(String id, {String? password}) async {
    setState(() => _busy = true);
    String? err;
    try {
      await ref.read(repositoryProvider).switchProfile(id, password: password);
    } catch (e) {
      err = '$e';
    }
    if (!mounted) return;
    setState(() => _busy = false);
    if (err != null) {
      setState(() => _pwdError = true);
      return;
    }
    ref.read(settingsProvider.notifier).reload();
    ref.read(profileRevisionProvider.notifier).bump();
    _close();
    if (mounted) context.go(Routes.home);
  }

  void _chooseProfile(Profile p) {
    if (p.id == _activeId) {
      _close();
      return;
    }
    if (p.locked) {
      setState(() {
        _lockTarget = p;
        _pwd.clear();
        _pwdError = false;
      });
      return;
    }
    _commitSwitch(p.id);
  }

  Future<void> _submitLock() async {
    final target = _lockTarget;
    if (target == null) return;
    await _commitSwitch(target.id, password: _pwd.text);
  }

  Future<void> _submitCreate() async {
    setState(() => _createError = null);
    final name = _newName.text.trim();
    final email = _newEmail.text.trim();
    final pwd = _newPwd.text;
    if (name.isEmpty || email.isEmpty || pwd.isEmpty) {
      setState(() => _createError = 'Name, email and password are required.');
      return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(repositoryProvider).createProfile(name, email, pwd);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _createError = '$e'.contains('email')
            ? 'That email is already registered.'
            : 'Could not create account.';
      });
      return;
    }
    // Switch the session into the freshly created (password-locked) account.
    final all = await ref.read(repositoryProvider).profiles();
    if (!mounted) return;
    final created = all.where((p) => p.email == email).toList();
    setState(() => _busy = false);
    if (created.isNotEmpty) {
      await _commitSwitch(created.first.id, password: pwd);
    } else {
      setState(() {
        _profiles = all;
        _view = _AcctView.switchAcct;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    // Rebuild the corner avatar after a switch/edit.
    ref.watch(profileRevisionProvider);
    final settings = ref.watch(settingsStoreProvider);
    return OverlayPortal(
      controller: _overlay,
      overlayChildBuilder: (context) => CompositedTransformFollower(
        link: _link,
        targetAnchor: Alignment.bottomRight,
        followerAnchor: Alignment.topRight,
        offset: const Offset(0, 8),
        child: Align(
          alignment: Alignment.topRight,
          child: TapRegion(
            groupId: _groupId,
            onTapOutside: (_) => _close(),
            child: Material(
              color: _cardBg,
              elevation: 8,
              borderRadius: BorderRadius.circular(12),
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: 320,
                  maxHeight: MediaQuery.sizeOf(context).height * 0.85,
                ),
                child: SizedBox(
                  width: 320,
                  child: SingleChildScrollView(child: _panel()),
                ),
              ),
            ),
          ),
        ),
      ),
      child: CompositedTransformTarget(
        link: _link,
        child: TapRegion(
          groupId: _groupId,
          child: Tooltip(
            message: 'Account',
            child: InkWell(
              customBorder: const CircleBorder(),
              onTap: _toggle,
              child: ProfileAvatar(
                avatar: settings.profileAvatar,
                colorHex: settings.profileColor,
                name: settings.profileName,
                size: 32,
              ),
            ),
          ),
        ),
      ),
    );
  }

  // ── Panels ────────────────────────────────────────────────────────────────
  Widget _panel() {
    if (_lockTarget != null) return _lockPanel(_lockTarget!);
    switch (_view) {
      case _AcctView.switchAcct:
        return _switchPanel();
      case _AcctView.create:
        return _createPanel();
      case _AcctView.appearance:
        return _appearancePanel();
      case _AcctView.language:
        return _languagePanel();
      case _AcctView.location:
        return _locationPanel();
      case _AcctView.about:
        return _aboutPanel();
      case _AcctView.main:
        return _mainPanel();
    }
  }

  Widget _mainPanel() {
    final settings = ref.watch(settingsStoreProvider);
    final name = settings.profileName.isEmpty ? 'Signed in' : settings.profileName;
    final themeMode = ref.watch(themeModeProvider);
    final themeLabel = _themeOpts
        .firstWhere((o) => o.$1 == _themeString(themeMode),
            orElse: () => _themeOpts.first)
        .$2;
    final region = ref.watch(regionProvider);
    final regionLabel = _regionOpts
        .firstWhere((o) => o.$1 == region, orElse: () => _regionOpts.first)
        .$2;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        // Centred account header.
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 16),
          child: Column(
            children: [
              ProfileAvatar(
                avatar: settings.profileAvatar,
                colorHex: settings.profileColor,
                name: name,
                size: 72,
              ),
              const SizedBox(height: 10),
              Text(name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                      fontSize: 15, fontWeight: FontWeight.w600)),
              if (settings.email.isNotEmpty)
                Text(settings.email,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: _muted)),
            ],
          ),
        ),
        _divider(),
        _group([
          _row(LucideIcons.userRound, 'Viewr Account',
              onTap: () => _pushPage(const AccountEditorScreen())),
          _row(LucideIcons.usersRound, 'Switch account',
              chevron: true,
              onTap: () => setState(() => _view = _AcctView.switchAcct)),
          _row(LucideIcons.logOut, 'Sign out', onTap: _signOut),
        ]),
        _divider(),
        _group([
          _row(LucideIcons.database, 'Your data in Viewr',
              onTap: () => _pushPage(const YourDataScreen())),
          _row(LucideIcons.palette, 'Appearance: $themeLabel',
              chevron: true,
              onTap: () => setState(() => _view = _AcctView.appearance)),
          _row(LucideIcons.languages, 'Display language: English',
              chevron: true,
              onTap: () => setState(() => _view = _AcctView.language)),
          _row(LucideIcons.globe, 'Location: $regionLabel',
              chevron: true,
              onTap: () => setState(() => _view = _AcctView.location)),
          _row(LucideIcons.keyboard, 'Keyboard shortcuts', onTap: () {
            _close();
            _showShortcuts(context);
          }),
        ]),
        _divider(),
        _group([
          _row(LucideIcons.settings, 'Settings',
              onTap: () => _pushPage(const SettingsScreen())),
        ]),
        _divider(),
        _group([
          _row(LucideIcons.circleHelp, 'Help', disabled: true),
          _row(LucideIcons.info, 'About',
              chevron: true,
              onTap: () => setState(() => _view = _AcctView.about)),
        ]),
      ],
    );
  }

  Widget _switchPanel() {
    return _sub('Switch account', () => setState(() => _view = _AcctView.main),
        Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final p in _profiles)
              InkWell(
                onTap: _busy ? null : () => _chooseProfile(p),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Row(
                    children: [
                      ProfileAvatar(
                        avatar: p.avatar ?? '',
                        colorHex: p.accent.isNotEmpty ? p.accent : p.color,
                        name: p.name,
                        size: 32,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(p.name,
                            maxLines: 1, overflow: TextOverflow.ellipsis),
                      ),
                      if (p.locked)
                        const Icon(LucideIcons.lock, size: 14, color: _muted),
                      if (p.id == _activeId)
                        const Padding(
                          padding: EdgeInsets.only(left: 6),
                          child: Icon(LucideIcons.check, size: 16),
                        ),
                    ],
                  ),
                ),
              ),
            InkWell(
              onTap: () => setState(() {
                _view = _AcctView.create;
                _createError = null;
              }),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                child: Row(
                  children: [
                    Container(
                      width: 32,
                      height: 32,
                      alignment: Alignment.center,
                      decoration: const BoxDecoration(
                          color: _hoverBg, shape: BoxShape.circle),
                      child: const Icon(LucideIcons.plus, size: 16),
                    ),
                    const SizedBox(width: 12),
                    const Text('Add account'),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 6),
          ],
        ));
  }

  Widget _createPanel() {
    return _sub('New account', () => setState(() => _view = _AcctView.switchAcct),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 12),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              _field(_newName, 'Name', autofocus: true),
              const SizedBox(height: 10),
              _field(_newEmail, 'Email',
                  keyboardType: TextInputType.emailAddress),
              const SizedBox(height: 10),
              _field(_newPwd, 'Password', obscure: true),
              if (_createError != null)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: Text(_createError!,
                        style: const TextStyle(
                            fontSize: 12, color: Color(0xFFF87171))),
                  ),
                ),
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: _busy ? null : _submitCreate,
                  child: const Text('Create account'),
                ),
              ),
            ],
          ),
        ));
  }

  Widget _appearancePanel() {
    final current = _themeString(ref.watch(themeModeProvider));
    return _sub('Appearance', () => setState(() => _view = _AcctView.main),
        Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (value, label, icon, hint) in _themeOpts)
              InkWell(
                onTap: () => ref.read(themeModeProvider.notifier).set(value),
                child: Padding(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Row(
                    children: [
                      Icon(icon, size: 18, color: _muted),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(label, style: const TextStyle(fontSize: 14)),
                            Text(hint,
                                style: const TextStyle(
                                    fontSize: 11, color: _muted)),
                          ],
                        ),
                      ),
                      if (current == value)
                        const Icon(LucideIcons.check, size: 16),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 6),
          ],
        ));
  }

  Widget _languagePanel() {
    return _sub(
        'Display language', () => setState(() => _view = _AcctView.main),
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 8, 16, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(child: Text('English', style: TextStyle(fontSize: 14))),
                  Icon(LucideIcons.check, size: 16),
                ],
              ),
              SizedBox(height: 8),
              Text('Viewr is currently available in English only.',
                  style: TextStyle(fontSize: 12, color: _muted)),
            ],
          ),
        ));
  }

  Widget _locationPanel() {
    final region = ref.watch(regionProvider);
    return _sub('Location', () => setState(() => _view = _AcctView.main),
        Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (code, label) in _regionOpts)
              InkWell(
                onTap: () => ref.read(regionProvider.notifier).set(code),
                child: Padding(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  child: Row(
                    children: [
                      Expanded(
                          child: Text(label, style: const TextStyle(fontSize: 14))),
                      if (region == code)
                        const Icon(LucideIcons.check, size: 16),
                    ],
                  ),
                ),
              ),
            const SizedBox(height: 6),
          ],
        ));
  }

  Widget _aboutPanel() {
    return _sub('About', () => setState(() => _view = _AcctView.main),
        const Padding(
          padding: EdgeInsets.fromLTRB(16, 8, 16, 20),
          child: Column(
            children: [
              CircleAvatar(
                radius: 24,
                backgroundColor: _hoverBg,
                child: Icon(LucideIcons.info, size: 22, color: _accent),
              ),
              SizedBox(height: 12),
              Text('Viewr',
                  style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
              SizedBox(height: 2),
              Text('Version 0.1.0',
                  style: TextStyle(fontSize: 12, color: _muted)),
              SizedBox(height: 12),
              Text('A private, self-hosted YouTube front-end.',
                  textAlign: TextAlign.center,
                  style: TextStyle(fontSize: 13, color: _muted)),
            ],
          ),
        ));
  }

  Widget _lockPanel(Profile p) {
    return Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: const [
            Icon(LucideIcons.lock, size: 16),
            SizedBox(width: 8),
            Text('Enter password', style: TextStyle(fontWeight: FontWeight.w600)),
          ]),
          const SizedBox(height: 12),
          Row(children: [
            ProfileAvatar(
              avatar: p.avatar ?? '',
              colorHex: p.accent.isNotEmpty ? p.accent : p.color,
              name: p.name,
              size: 36,
            ),
            const SizedBox(width: 12),
            Expanded(
                child: Text(p.name,
                    maxLines: 1, overflow: TextOverflow.ellipsis)),
          ]),
          const SizedBox(height: 12),
          _field(_pwd, 'Password',
              obscure: true,
              autofocus: true,
              onChanged: (_) {
                if (_pwdError) setState(() => _pwdError = false);
              },
              onSubmitted: (_) => _submitLock()),
          if (_pwdError)
            const Padding(
              padding: EdgeInsets.only(top: 6),
              child: Text('Incorrect password',
                  style: TextStyle(fontSize: 12, color: Color(0xFFF87171))),
            ),
          const SizedBox(height: 12),
          Row(
            mainAxisAlignment: MainAxisAlignment.end,
            children: [
              TextButton(
                  onPressed: () => setState(() => _lockTarget = null),
                  child: const Text('Cancel')),
              const SizedBox(width: 8),
              FilledButton(
                  onPressed: _busy ? null : _submitLock,
                  child: const Text('Unlock')),
            ],
          ),
        ],
      ),
    );
  }

  // ── Small building blocks ───────────────────────────────────────────────────
  String _themeString(ThemeMode m) => switch (m) {
        ThemeMode.dark => 'dark',
        ThemeMode.light => 'light',
        ThemeMode.system => 'system',
      };

  Widget _group(List<Widget> children) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Column(mainAxisSize: MainAxisSize.min, children: children),
      );

  Widget _divider() => const Divider(height: 1, thickness: 1, color: _border);

  Widget _row(IconData icon, String label,
      {VoidCallback? onTap, bool chevron = false, bool disabled = false}) {
    return InkWell(
      onTap: disabled ? null : onTap,
      child: Opacity(
        opacity: disabled ? 0.4 : 1,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Row(
            children: [
              Icon(icon, size: 18, color: _muted),
              const SizedBox(width: 16),
              Expanded(
                  child: Text(label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 14))),
              if (chevron)
                const Icon(LucideIcons.chevronRight, size: 16, color: _muted),
            ],
          ),
        ),
      ),
    );
  }

  // Sub-panel shell: back arrow + title header, then content.
  Widget _sub(String title, VoidCallback onBack, Widget child) {
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 8, 12, 4),
          child: Row(
            children: [
              InkWell(
                customBorder: const CircleBorder(),
                onTap: onBack,
                child: const Padding(
                  padding: EdgeInsets.all(8),
                  child: Icon(LucideIcons.arrowLeft, size: 18),
                ),
              ),
              const SizedBox(width: 4),
              Text(title,
                  style: const TextStyle(fontWeight: FontWeight.w600)),
            ],
          ),
        ),
        child,
      ],
    );
  }

  Widget _field(TextEditingController c, String hint,
      {bool obscure = false,
      bool autofocus = false,
      TextInputType? keyboardType,
      ValueChanged<String>? onChanged,
      ValueChanged<String>? onSubmitted}) {
    return TextField(
      controller: c,
      obscureText: obscure,
      autofocus: autofocus,
      keyboardType: keyboardType,
      onChanged: onChanged,
      onSubmitted: onSubmitted,
      style: const TextStyle(fontSize: 14),
      decoration: InputDecoration(
        isDense: true,
        hintText: hint,
        hintStyle: const TextStyle(color: _muted),
        filled: true,
        fillColor: _inputBg,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: _border),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(8),
          borderSide: const BorderSide(color: _border),
        ),
      ),
    );
  }

  void _showShortcuts(BuildContext context) {
    const shortcuts = <(String, String)>[
      ('Space / k', 'Play or pause'),
      ('← / →', 'Seek 5 seconds'),
      ('j / l', 'Seek 10 seconds'),
      ('f', 'Toggle fullscreen'),
      ('m', 'Mute'),
    ];
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: _cardBg,
        title: const Text('Keyboard shortcuts'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final (keys, desc) in shortcuts)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: _inputBg,
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(color: _border),
                      ),
                      child: Text(keys, style: const TextStyle(fontSize: 12)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                        child: Text(desc, style: const TextStyle(fontSize: 13))),
                  ],
                ),
              ),
          ],
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Close')),
        ],
      ),
    );
  }
}
