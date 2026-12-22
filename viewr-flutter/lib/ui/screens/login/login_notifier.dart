import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers.dart';
import '../../../data/repository.dart';
import '../../../data/settings_store.dart';

class LoginState {
  final String baseUrl;
  final String email;
  final String password;
  final bool loading;
  final String? error;

  const LoginState({
    this.baseUrl = '',
    this.email = '',
    this.password = '',
    this.loading = false,
    this.error,
  });

  LoginState copyWith({
    String? baseUrl,
    String? email,
    String? password,
    bool? loading,
    Object? error = _sentinel,
  }) =>
      LoginState(
        baseUrl: baseUrl ?? this.baseUrl,
        email: email ?? this.email,
        password: password ?? this.password,
        loading: loading ?? this.loading,
        error: identical(error, _sentinel) ? this.error : error as String?,
      );

  static const _sentinel = Object();
}

class LoginNotifier extends Notifier<LoginState> {
  late final Repository _repo;
  late final SettingsStore _settings;

  @override
  LoginState build() {
    _repo = ref.read(repositoryProvider);
    _settings = ref.read(settingsStoreProvider);
    // Pre-fill the last-used server and email so re-login is one tap.
    return LoginState(baseUrl: _settings.baseUrl, email: _settings.email);
  }

  void onBaseUrl(String v) => state = state.copyWith(baseUrl: v, error: null);
  void onEmail(String v) => state = state.copyWith(email: v, error: null);
  void onPassword(String v) => state = state.copyWith(password: v, error: null);

  /// Returns true on success so the screen can navigate.
  Future<bool> login() async {
    final s = state;
    if (s.baseUrl.isEmpty || s.email.isEmpty || s.password.isEmpty) {
      state = s.copyWith(error: 'Fill in server, email and password');
      return false;
    }
    state = s.copyWith(loading: true, error: null);
    try {
      await _repo.login(s.baseUrl, s.email, s.password);
      state = state.copyWith(loading: false);
      return true;
    } catch (e) {
      state = state.copyWith(
          loading: false, error: _message(e).isEmpty ? 'Login failed' : _message(e));
      return false;
    }
  }

  String _message(Object e) =>
      e is Exception ? e.toString().replaceFirst('Exception: ', '') : e.toString();
}

final loginNotifierProvider =
    NotifierProvider<LoginNotifier, LoginState>(LoginNotifier.new);
