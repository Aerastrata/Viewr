/// In-memory snapshot of the connection settings, read on every HTTP request by
/// the dio interceptor. Kept in sync with [SettingsStore] (the persisted copy).
///
/// Mirrors the Kotlin `Session` object: a process-wide singleton so the network
/// layer always sees the current base URL + token without threading them through.
class Session {
  Session._();
  static final Session instance = Session._();

  String baseUrl = '';
  String? token;

  /// Whether the first-run source/onboarding wizard has been completed (or
  /// skipped). Loaded from [SettingsStore] at startup; the router gates on it.
  bool onboardingDone = false;

  bool get isLoggedIn => baseUrl.isNotEmpty && (token?.isNotEmpty ?? false);
}

/// Convenience accessor matching the Kotlin `Session.xxx` call sites.
Session get session => Session.instance;
