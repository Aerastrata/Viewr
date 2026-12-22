import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';

import '../session.dart';

/// Flip to true to log per-request latency to logcat (`flutter` tag). Temporary
/// instrumentation for profiling the feed load.
const bool kLogApiTiming = false;

/// Single dio instance. The real server is injected per-request by an
/// interceptor that reads [Session.baseUrl] (so the user can change servers
/// without rebuilding the stack), and the bearer token is attached the same way.
///
/// Ported from the Kotlin `ApiClient` (Retrofit + OkHttp interceptors).
class ApiClient {
  ApiClient._();
  static final ApiClient instance = ApiClient._();

  late final Dio dio = _build();

  Dio _build() {
    final d = Dio(
      BaseOptions(
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 30),
        // Don't throw on non-2xx; callers inspect status where they need to
        // (mirrors Retrofit's `Response<Unit>` returns for toggle endpoints).
        validateStatus: (code) => code != null && code < 500,
      ),
    );
    d.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final base = session.baseUrl;
          if (base.isEmpty) {
            return handler.reject(
              DioException(
                requestOptions: options,
                message: 'Server URL is not configured',
                type: DioExceptionType.cancel,
              ),
            );
          }
          // dio joins baseUrl + path by string concatenation, and endpoint paths
          // are relative ("api/..."), so the base must end with a slash or the
          // first path segment fuses onto the host (…viewr.dev + api → …devapi).
          options.baseUrl = base.endsWith('/') ? base : '$base/';
          final token = session.token;
          if (token != null && token.isNotEmpty) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          if (kLogApiTiming) {
            options.extra['t0'] = DateTime.now().millisecondsSinceEpoch;
          }
          handler.next(options);
        },
        onResponse: (response, handler) {
          _logTiming(response.requestOptions, response.statusCode);
          handler.next(response);
        },
        onError: (err, handler) {
          _logTiming(err.requestOptions, err.response?.statusCode, err: true);
          handler.next(err);
        },
      ),
    );
    return d;
  }

  void _logTiming(RequestOptions o, int? status, {bool err = false}) {
    if (!kLogApiTiming) return;
    final t0 = o.extra['t0'] as int?;
    if (t0 == null) return;
    final ms = DateTime.now().millisecondsSinceEpoch - t0;
    debugPrint('[api] ${o.method} ${o.path} → ${status ?? (err ? 'ERR' : '?')} ${ms}ms');
  }
}
