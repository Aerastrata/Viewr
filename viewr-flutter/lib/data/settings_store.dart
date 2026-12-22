import 'package:shared_preferences/shared_preferences.dart';

import 'session.dart';
import 'web_origin.dart';

/// Persists the server base URL, bearer token, last-used email, the recent-feed
/// exclusion set, and a cached copy of the active profile (for instant header
/// rendering). Mirrors every change into [Session] so the network layer always
/// sees current values. Ported from the Kotlin DataStore-backed `SettingsStore`.
class SettingsStore {
  SettingsStore._(this._prefs);
  final SharedPreferences _prefs;

  static const _baseUrlKey = 'base_url';
  static const _tokenKey = 'token';
  static const _emailKey = 'email';
  static const _recentFeedKey = 'recent_feed_ids';
  static const _recentSearchesKey = 'recent_searches';
  static const _recentSearchesCap = 20;
  static const _profileIdKey = 'profile_id';
  static const _profileNameKey = 'profile_name';
  static const _profileAvatarKey = 'profile_avatar';
  static const _profileColorKey = 'profile_color';
  static const _onboardingDoneKey = 'onboarding_done';
  static const _themeModeKey = 'theme_mode';
  static const _regionKey = 'region';

  /// Public Viewr server. Used as the default and for migrating old LAN configs.
  static const defaultBaseUrl = 'https://home.viewr.dev';
  static const _recentFeedCap = 120;

  /// Load persisted values, hydrate [Session], and return the store. Call once
  /// at startup (equivalent to the Kotlin `hydrate()`).
  static Future<SettingsStore> create() async {
    final prefs = await SharedPreferences.getInstance();
    final store = SettingsStore._(prefs);
    final stored = prefs.getString(_baseUrlKey);
    // On web the client is served by the gateway itself, so it always talks to
    // its own origin (same-origin → no CORS, works in dev and prod). Native
    // clients use the stored/default server URL.
    final webOrigin = currentWebOrigin();
    final resolved = webOrigin ??
        ((stored == null || stored.isEmpty || _isLegacyLanUrl(stored))
            ? defaultBaseUrl
            : stored);
    if (resolved != stored) await prefs.setString(_baseUrlKey, resolved);
    session.baseUrl = resolved;
    session.token = prefs.getString(_tokenKey);
    // Migrate existing installs past onboarding: a user who is already logged in
    // (has a token) shouldn't be dropped into the first-run wizard on update.
    final storedDone = prefs.getBool(_onboardingDoneKey);
    final alreadyLoggedIn = (session.token?.isNotEmpty ?? false);
    session.onboardingDone = storedDone ?? alreadyLoggedIn;
    if (storedDone == null && alreadyLoggedIn) {
      await prefs.setBool(_onboardingDoneKey, true);
    }
    return store;
  }

  Future<void> setOnboardingDone(bool done) async {
    session.onboardingDone = done;
    await _prefs.setBool(_onboardingDoneKey, done);
  }

  String get baseUrl => _prefs.getString(_baseUrlKey) ?? defaultBaseUrl;
  String? get token => _prefs.getString(_tokenKey);
  String get email => _prefs.getString(_emailKey) ?? '';

  String get profileId => _prefs.getString(_profileIdKey) ?? '';
  String get profileName => _prefs.getString(_profileNameKey) ?? '';
  String get profileAvatar => _prefs.getString(_profileAvatarKey) ?? '';
  String get profileColor => _prefs.getString(_profileColorKey) ?? '#3ea6ff';

  /// Device-local UI preferences (match the web client's localStorage keys):
  /// theme mode ('system'|'dark'|'light') and content region (ISO code).
  String get themeMode => _prefs.getString(_themeModeKey) ?? 'system';
  Future<void> setThemeMode(String mode) =>
      _prefs.setString(_themeModeKey, mode);

  String get region => _prefs.getString(_regionKey) ?? 'US';
  Future<void> setRegion(String code) => _prefs.setString(_regionKey, code);

  List<String> get recentFeedIds =>
      (_prefs.getString(_recentFeedKey) ?? '')
          .split(',')
          .where((s) => s.isNotEmpty)
          .toList();

  /// Local search history (newest first). Device-only — there's no server-side
  /// search history — so it's stored here and edited from the search screen.
  List<String> get recentSearches =>
      _prefs.getStringList(_recentSearchesKey) ?? const [];

  Future<void> addRecentSearch(String query) async {
    final q = query.trim();
    if (q.isEmpty) return;
    final merged = [q, ...recentSearches.where((e) => e != q)];
    await _prefs.setStringList(
        _recentSearchesKey, merged.take(_recentSearchesCap).toList());
  }

  Future<void> removeRecentSearch(String query) async {
    final next = recentSearches.where((e) => e != query).toList();
    await _prefs.setStringList(_recentSearchesKey, next);
  }

  Future<void> clearRecentSearches() =>
      _prefs.remove(_recentSearchesKey).then((_) {});

  /// Prepend just-shown ids (newest first), de-dupe, and cap the stored set.
  Future<void> pushRecentFeedIds(List<String> ids,
      {int cap = _recentFeedCap}) async {
    if (ids.isEmpty) return;
    final existing = recentFeedIds;
    final merged = <String>[];
    for (final id in [...ids, ...existing]) {
      if (id.isNotEmpty && !merged.contains(id)) merged.add(id);
    }
    await _prefs.setString(
        _recentFeedKey, merged.take(cap).join(','));
  }

  Future<void> setBaseUrl(String url) async {
    final normalized = normalizeBaseUrl(url);
    session.baseUrl = normalized;
    await _prefs.setString(_baseUrlKey, normalized);
  }

  Future<void> setSession(String token, String email) async {
    session.token = token;
    await _prefs.setString(_tokenKey, token);
    await _prefs.setString(_emailKey, email);
  }

  /// Cache the active profile for header rendering. Blank name clears the cache.
  Future<void> setActiveProfile(
      String id, String name, String? avatar, String? color) async {
    await _prefs.setString(_profileIdKey, id);
    await _prefs.setString(_profileNameKey, name);
    if (avatar == null || avatar.isEmpty) {
      await _prefs.remove(_profileAvatarKey);
    } else {
      await _prefs.setString(_profileAvatarKey, avatar);
    }
    await _prefs.setString(_profileColorKey, color ?? '#3ea6ff');
  }

  Future<void> clearToken() async {
    session.token = null;
    await _prefs.remove(_tokenKey);
    await _prefs.remove(_profileIdKey);
    await _prefs.remove(_profileNameKey);
    await _prefs.remove(_profileAvatarKey);
    await _prefs.remove(_profileColorKey);
  }

  /// Strip a trailing slash and default to https:// when no scheme is given.
  static String normalizeBaseUrl(String raw) {
    var url = raw.trim();
    if (url.isEmpty) return '';
    if (!url.startsWith('http://') && !url.startsWith('https://')) {
      url = 'https://$url';
    }
    return url.endsWith('/') ? url.substring(0, url.length - 1) : url;
  }

  /// Earlier builds saved a local-network address; treat those as stale.
  static bool _isLegacyLanUrl(String url) {
    final u = url.toLowerCase();
    return u.contains('192.168.') ||
        u.contains('10.0.') ||
        u.contains('localhost') ||
        u.contains('127.0.0.1') ||
        u.contains(':3001');
  }
}
